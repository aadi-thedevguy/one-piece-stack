import { getFormProps, getInputProps, useForm } from "@conform-to/react";
import { getZodConstraint, parseWithZod } from "@conform-to/zod";
import { invariantResponse } from "@epic-web/invariant";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import { ChevronDown, UserPlus } from "lucide-react";
import { data, Form, useFetcher } from "react-router";
import { ErrorList, Field } from "~/components/layout/forms";
import { StatusButton } from "~/components/layout/status-button";
import { OrganisationRoleBadge } from "~/components/organisation/role-badge";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "~/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { requireOrgMember } from "~/lib/auth/organisation.server";
import { prisma } from "~/lib/db.server";
import {
  formatOrgRoleLabel,
  getOrganisationSeatSummary,
  isOrgSystemRole,
  ORG_ROLE_MEMBER,
  ORG_ROLE_OWNER,
  ORG_SYSTEM_ROLES,
} from "~/lib/organisation";
import {
  activePendingInviteWhere,
  expireStaleOrganisationInvites,
} from "~/lib/organisation.server";
import { useDoubleCheck, useIsPending } from "~/lib/utils";
import { requireUserMiddleware } from "~/middleware.server";
import type { Route } from "./+types/dashboard";
import {
  changeMemberRoleAction,
  getOrganisationCapabilityFlags,
  InviteMemberSchema,
  inviteMemberAction,
  revokeInviteAction,
  toggleRolePermissionAction,
} from "./dashboard.server";

export const handle: SEOHandle = {
  getSitemapEntries: () => null,
};

export const middleware = [requireUserMiddleware];

export async function loader({ request, params }: Route.LoaderArgs) {
  const slug = params.slug;
  invariantResponse(slug, "Organisation slug required", { status: 400 });
  const context = await requireOrgMember(request, slug);
  const capabilities = getOrganisationCapabilityFlags(context.membership);
  await expireStaleOrganisationInvites(context.organisation.id);

  const [members, roles, permissions, invites] = await Promise.all([
    capabilities.canReadMembers
      ? prisma.organisationMember.findMany({
          where: { organisationId: context.organisation.id },
          select: {
            id: true,
            createdAt: true,
            role: { select: { id: true, name: true } },
            user: {
              select: {
                id: true,
                name: true,
                username: true,
                email: true,
              },
            },
          },
          orderBy: [{ role: { name: "asc" } }, { createdAt: "asc" }],
        })
      : Promise.resolve([]),
    capabilities.canReadRoles ||
    capabilities.canInvite ||
    capabilities.canUpdateMember
      ? prisma.role.findMany({
          where: { name: { in: [...ORG_SYSTEM_ROLES] } },
          select: {
            id: true,
            name: true,
            description: true,
            permissions: {
              where: {
                entity: { in: ["organisation", "member", "role", "invite"] },
                access: "any",
              },
              select: { id: true },
            },
          },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    capabilities.canReadRoles
      ? prisma.permission.findMany({
          where: {
            entity: { in: ["organisation", "member", "role", "invite"] },
            access: "any",
          },
          select: {
            id: true,
            action: true,
            entity: true,
            access: true,
          },
          orderBy: [{ entity: "asc" }, { action: "asc" }],
        })
      : Promise.resolve([]),
    capabilities.canReadInvites
      ? prisma.organisationInvite.findMany({
          where: activePendingInviteWhere(context.organisation.id),
          select: {
            id: true,
            email: true,
            expiresAt: true,
            createdAt: true,
            role: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
  ]);

  const memberCount = capabilities.canReadMembers
    ? members.length
    : await prisma.organisationMember.count({
        where: { organisationId: context.organisation.id },
      });
  const pendingInviteCount = capabilities.canReadInvites
    ? invites.length
    : await prisma.organisationInvite.count({
        where: activePendingInviteWhere(context.organisation.id),
      });

  const seats = getOrganisationSeatSummary({
    memberCount,
    pendingInviteCount,
    maxSeats: context.organisation.maxSeats,
  });

  const inviteRoles = roles.filter((role) => role.name !== ORG_ROLE_OWNER);

  return data({
    organisation: context.organisation,
    membership: {
      id: context.membership.id,
      roleName: context.membership.role.name,
    },
    ...capabilities,
    seats,
    members,
    roles: roles.map((role) => ({
      ...role,
      isSystem: isOrgSystemRole(role.name),
    })),
    inviteRoles,
    permissions,
    invites,
  });
}

export async function action({ request, params }: Route.ActionArgs) {
  const slug = params.slug;
  invariantResponse(slug, "Organisation slug required", { status: 400 });
  const formData = await request.formData();
  const intent = String(formData.get("intent") || "");

  switch (intent) {
    case "invite-member":
      return inviteMemberAction({ request, slug, formData });
    case "change-member-role":
      return changeMemberRoleAction({ request, slug, formData });
    case "revoke-invite":
      return revokeInviteAction({ request, slug, formData });
    case "toggle-role-permission":
      return toggleRolePermissionAction({ request, slug, formData });
    default:
      throw new Response(`Unknown intent: ${intent}`, { status: 400 });
  }
}

export const meta: Route.MetaFunction = ({ data: routeData }) => [
  {
    title: routeData?.organisation
      ? `${routeData.organisation.name} | Organisation`
      : "Organisation Dashboard",
  },
];

const MEMBER_NAME_SPLIT_REGEX = /\s+/;

function memberInitials(name: string | null, username: string) {
  const source = (name || username).trim();
  const parts = source.split(MEMBER_NAME_SPLIT_REGEX).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function OrganisationDashboardRoute({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  const isPending = useIsPending();
  const defaultInviteRoleId =
    loaderData.inviteRoles.find((role) => role.name === ORG_ROLE_MEMBER)?.id ??
    loaderData.inviteRoles[0]?.id ??
    "";
  const [inviteForm, inviteFields] = useForm({
    id: "invite-member-form",
    constraint: getZodConstraint(InviteMemberSchema),
    lastResult: actionData?.result,
    onValidate({ formData }) {
      return parseWithZod(formData, { schema: InviteMemberSchema });
    },
    defaultValue: {
      intent: "invite-member",
      email: "",
      roleId: defaultInviteRoleId,
    },
  });

  return (
    <div className="space-y-6">
      <Tabs defaultValue="members">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <TabsList>
            <TabsTrigger value="members">
              Members ({loaderData.seats.memberCount})
            </TabsTrigger>
            <TabsTrigger value="invites">
              Invites ({loaderData.seats.pendingInviteCount})
            </TabsTrigger>
            <TabsTrigger value="roles">Roles & permissions</TabsTrigger>
          </TabsList>
          {loaderData.canInvite ? (
            <Button asChild>
              <a href="#invite-member">
                <UserPlus className="mr-2 h-4 w-4" />
                Invite
              </a>
            </Button>
          ) : null}
        </div>

        <TabsContent className="mt-6 space-y-8" value="members">
          {loaderData.canReadMembers ? null : (
            <p className="text-muted-foreground text-sm">
              You need the <code>read:member</code> permission to view the
              member list.
            </p>
          )}
          {loaderData.canInvite ? (
            <section
              className="space-y-4 rounded-lg border bg-muted/20 p-6"
              id="invite-member"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-xl">Invite member</h2>
                  <p className="text-muted-foreground text-sm">
                    Send an email invite with Admin or Member access.
                    {loaderData.seats.isLimited
                      ? ` ${loaderData.seats.seatsUsed}/${loaderData.seats.maxSeats} seats used.`
                      : " Seat limits are optional for future billing."}
                  </p>
                </div>
                <Badge variant="outline">
                  {loaderData.seats.isAtCapacity
                    ? "At capacity"
                    : "Ready to invite"}
                </Badge>
              </div>
              <Form
                className="grid gap-2 md:grid-cols-[1fr_200px_auto]"
                method="POST"
                {...getFormProps(inviteForm)}
              >
                <input name="intent" type="hidden" value="invite-member" />
                <Field
                  className="mb-0"
                  errors={inviteFields.email.errors}
                  inputProps={getInputProps(inviteFields.email, {
                    type: "email",
                  })}
                  labelProps={{
                    htmlFor: inviteFields.email.id,
                    children: "Email",
                  }}
                />
                <div>
                  <label
                    className="mb-2 block font-medium text-sm"
                    htmlFor={inviteFields.roleId.id}
                  >
                    Role
                  </label>
                  <select
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs"
                    defaultValue={inviteFields.roleId.initialValue}
                    id={inviteFields.roleId.id}
                    name={inviteFields.roleId.name}
                  >
                    {loaderData.inviteRoles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {formatOrgRoleLabel(role.name)}
                      </option>
                    ))}
                  </select>
                  <div className="min-h-8 px-4 pt-1 pb-3">
                    <ErrorList errors={inviteFields.roleId.errors} />
                  </div>
                </div>
                <div className="flex items-start pt-7">
                  <StatusButton
                    disabled={isPending || loaderData.seats.isAtCapacity}
                    status={
                      isPending ? "pending" : (inviteForm.status ?? "idle")
                    }
                    type="submit"
                  >
                    <UserPlus className="mr-2 h-4 w-4" />
                    Invite
                  </StatusButton>
                </div>
              </Form>
              <ErrorList errors={inviteForm.errors} id={inviteForm.errorId} />
            </section>
          ) : null}

          {loaderData.canReadMembers ? (
            <section className="space-y-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-xl">Team members</h2>
                  <p className="text-muted-foreground text-sm">
                    Owners, admins, and members with organisation-scoped access.
                  </p>
                </div>
              </div>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Member</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Joined</TableHead>
                      {loaderData.canUpdateMember ? (
                        <TableHead className="text-right">Actions</TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loaderData.members.map((member) => (
                      <TableRow key={member.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div
                              aria-hidden="true"
                              className="flex h-9 w-9 items-center justify-center rounded-full bg-muted font-medium text-xs"
                            >
                              {memberInitials(
                                member.user.name,
                                member.user.username
                              )}
                            </div>
                            <div className="flex flex-col">
                              <span className="font-medium">
                                {member.user.name || member.user.username}
                              </span>
                              <span className="text-muted-foreground text-xs">
                                {member.user.email}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <OrganisationRoleBadge roleName={member.role.name} />
                        </TableCell>
                        <TableCell>
                          {new Date(member.createdAt).toLocaleDateString()}
                        </TableCell>
                        {loaderData.canUpdateMember ? (
                          <TableCell className="text-right">
                            <MemberRoleMenu
                              memberId={member.id}
                              roles={loaderData.roles}
                              selectedRoleId={member.role.id}
                            />
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>
          ) : null}
        </TabsContent>

        <TabsContent className="mt-6 space-y-4" value="invites">
          <div>
            <h2 className="font-semibold text-xl">Pending invites</h2>
            <p className="text-muted-foreground text-sm">
              Invites expire automatically. Revoke anytime before acceptance.
            </p>
          </div>
          {loaderData.canReadInvites ? null : (
            <p className="text-muted-foreground text-sm">
              You need the <code>read:invite</code> permission to view invites.
            </p>
          )}
          {loaderData.canReadInvites && loaderData.invites.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No pending invites right now.
            </p>
          ) : null}
          {loaderData.canReadInvites && loaderData.invites.length > 0 ? (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Expires</TableHead>
                    {loaderData.canDeleteInvite ? (
                      <TableHead className="text-right">Actions</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loaderData.invites.map((invite) => (
                    <TableRow key={invite.id}>
                      <TableCell>{invite.email}</TableCell>
                      <TableCell>
                        <OrganisationRoleBadge roleName={invite.role.name} />
                      </TableCell>
                      <TableCell>
                        {new Date(invite.expiresAt).toLocaleDateString()}
                      </TableCell>
                      {loaderData.canDeleteInvite ? (
                        <TableCell className="text-right">
                          <RevokeInviteButton inviteId={invite.id} />
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent className="mt-6 space-y-6" value="roles">
          <div>
            <h2 className="font-semibold text-xl">Roles & permissions</h2>
            <p className="text-muted-foreground text-sm">
              Shared Role / Permission rows power Owner, Admin, and Member.
              Platform admin stays a separate role.
            </p>
          </div>
          {loaderData.canReadRoles ? null : (
            <p className="text-muted-foreground text-sm">
              You need the <code>read:role</code> permission to view role
              accesses.
            </p>
          )}
          {loaderData.canManageRoles ? null : loaderData.canReadRoles ? (
            <p className="text-muted-foreground text-sm">
              You need the <code>update:role</code> permission to edit role
              accesses.
            </p>
          ) : null}
          <div className="space-y-6">
            {loaderData.canReadRoles
              ? loaderData.roles.map((role) => {
                  const enabledIds = new Set(
                    role.permissions.map((permission) => permission.id)
                  );
                  return (
                    <section
                      className="space-y-3 rounded-lg border p-5"
                      key={role.id}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <h3 className="font-medium text-lg">
                              {formatOrgRoleLabel(role.name)}
                            </h3>
                            <OrganisationRoleBadge roleName={role.name} />
                          </div>
                          <p className="text-muted-foreground text-sm">
                            {role.description || "No description"}
                          </p>
                        </div>
                        {role.isSystem ? (
                          <Badge variant="outline">System</Badge>
                        ) : null}
                      </div>
                      <div className="grid gap-2 md:grid-cols-2">
                        {loaderData.permissions.map((permission) => {
                          const label = `${permission.action}:${permission.entity}`;
                          const enabled = enabledIds.has(permission.id);
                          return (
                            <label
                              className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                              htmlFor={`${role.id}-${permission.id}`}
                              key={permission.id}
                            >
                              <span>
                                <span className="font-medium">{label}</span>
                                <span className="ml-2 text-muted-foreground">
                                  ({permission.access})
                                </span>
                              </span>
                              <PermissionToggle
                                disabled={
                                  !loaderData.canManageRoles ||
                                  (role.name === ORG_ROLE_OWNER &&
                                    loaderData.membership.roleName !==
                                      ORG_ROLE_OWNER)
                                }
                                enabled={enabled}
                                permissionId={permission.id}
                                roleId={role.id}
                              />
                            </label>
                          );
                        })}
                      </div>
                    </section>
                  );
                })
              : null}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MemberRoleMenu({
  memberId,
  roles,
  selectedRoleId,
}: {
  memberId: string;
  roles: { id: string; name: string }[];
  selectedRoleId: string;
}) {
  const fetcher = useFetcher();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" type="button" variant="outline">
          Change role <ChevronDown className="ml-2 h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {roles.map((role) => (
          <DropdownMenuCheckboxItem
            checked={role.id === selectedRoleId}
            key={role.id}
            onCheckedChange={() => {
              if (role.id === selectedRoleId) return;
              fetcher.submit(
                {
                  intent: "change-member-role",
                  memberId,
                  roleId: role.id,
                },
                { method: "POST" }
              );
            }}
          >
            {formatOrgRoleLabel(role.name)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function RevokeInviteButton({ inviteId }: { inviteId: string }) {
  const fetcher = useFetcher();
  const dc = useDoubleCheck();
  return (
    <fetcher.Form method="POST">
      <input name="intent" type="hidden" value="revoke-invite" />
      <input name="inviteId" type="hidden" value={inviteId} />
      <Button
        size="sm"
        type="submit"
        variant={dc.doubleCheck ? "destructive" : "outline"}
        {...dc.getButtonProps()}
      >
        {dc.doubleCheck ? "Confirm revoke" : "Revoke"}
      </Button>
    </fetcher.Form>
  );
}

function PermissionToggle({
  roleId,
  permissionId,
  enabled,
  disabled,
}: {
  roleId: string;
  permissionId: string;
  enabled: boolean;
  disabled: boolean;
}) {
  const fetcher = useFetcher();
  const pending = fetcher.state !== "idle";
  return (
    <input
      aria-label="Toggle permission"
      checked={enabled}
      disabled={disabled || pending}
      id={`${roleId}-${permissionId}`}
      onChange={() => {
        fetcher.submit(
          {
            intent: "toggle-role-permission",
            roleId,
            permissionId,
            enabled: enabled ? "false" : "true",
          },
          { method: "POST" }
        );
      }}
      type="checkbox"
    />
  );
}
