import {
  getFormProps,
  getInputProps,
  type SubmissionResult,
  useForm,
  useInputControl,
} from "@conform-to/react";
import { getZodConstraint, parseWithZod } from "@conform-to/zod";
import { invariantResponse } from "@epic-web/invariant";
import type { SEOHandle } from "@nasa-gcn/remix-seo";
import {
  Check,
  ChevronDown,
  Copy,
  KeyRound,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { data, Form, useFetcher } from "react-router";
import {
  AuthenticityTokenInput,
  useAuthenticityToken,
} from "remix-utils/csrf/react";
import { ErrorList } from "~/components/layout/forms";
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
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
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
import { getOrganisationBillingStateByOrgId } from "~/lib/billing.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import {
  formatOrgRoleLabel,
  getOrganisationSeatSummary,
  isOrgSystemRole,
  ORG_ROLE_MEMBER,
  ORG_ROLE_OWNER,
} from "~/lib/organisation";
import {
  activePendingInviteWhere,
  ensureOrganisationPermissions,
  expireStaleOrganisationInvites,
  ORG_PERMISSION_ENTITIES,
  syncOwnerApiTokenPermissionsIfMissing,
} from "~/lib/organisation.server";
import { useDoubleCheck, useIsPending } from "~/lib/utils";
import {
  CreateApiTokenSchema,
  CreateOrganisationRoleSchema,
  InviteMemberSchema,
  UpdateOrganisationSchema,
} from "~/lib/validations/organisation-validation";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";
import type { Route } from "./+types/dashboard";
import {
  changeMemberRoleAction,
  createApiTokenAction,
  createRoleAction,
  deleteApiTokenAction,
  deleteMemberDataAction,
  deleteRoleAction,
  getOrganisationCapabilityFlags,
  inviteMemberAction,
  revokeApiTokenAction,
  revokeInviteAction,
  updateApiTokenExpiryAction,
  updateOrganisationAction,
  updateRolePermissionsAction,
} from "./dashboard.server";

export const handle: SEOHandle = {
  getSitemapEntries: () => null,
};

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request, params }: Route.LoaderArgs) {
  const slug = params.slug;
  invariantResponse(slug, "Organisation slug required", { status: 400 });
  const context = await requireOrgMember(request, slug);
  const capabilities = getOrganisationCapabilityFlags(context);
  await expireStaleOrganisationInvites(context.organisation.id);

  if (capabilities.canReadRoles) {
    await ensureOrganisationPermissions();
    await syncOwnerApiTokenPermissionsIfMissing(context.organisation.id);
  }

  const [
    members,
    tokenMembers,
    roles,
    permissions,
    invites,
    apiTokens,
    billingState,
  ] = await Promise.all([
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
    capabilities.canCreateApiToken && !capabilities.canReadMembers
      ? prisma.organisationMember.findMany({
          where: { organisationId: context.organisation.id },
          select: {
            id: true,
            role: { select: { name: true } },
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
          where: {
            organisationId: context.organisation.id,
            scope: context.organisation.id,
          },
          select: {
            id: true,
            name: true,
            description: true,
            permissions: {
              where: {
                entity: { in: [...ORG_PERMISSION_ENTITIES] },
              },
              select: { id: true },
            },
            _count: {
              select: {
                organisationMembers: true,
                organisationInvites: { where: { status: "pending" } },
              },
            },
          },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
    capabilities.canReadRoles
      ? prisma.permission.findMany({
          where: {
            entity: { in: [...ORG_PERMISSION_ENTITIES] },
          },
          select: {
            id: true,
            action: true,
            entity: true,
            access: true,
          },
          orderBy: [{ entity: "asc" }, { access: "asc" }, { action: "asc" }],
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
    capabilities.canReadApiTokens
      ? prisma.apiToken.findMany({
          where: {
            user: {
              organisationMemberships: {
                some: { organisationId: context.organisation.id },
              },
            },
          },
          select: {
            id: true,
            name: true,
            tokenPrefix: true,
            expiresAt: true,
            revokedAt: true,
            lastUsedAt: true,
            createdAt: true,
            user: {
              select: {
                id: true,
                name: true,
                username: true,
                email: true,
                organisationMemberships: {
                  where: { organisationId: context.organisation.id },
                  take: 1,
                  select: { role: { select: { name: true } } },
                },
              },
            },
          },
          orderBy: [{ revokedAt: "asc" }, { createdAt: "desc" }],
        })
      : Promise.resolve([]),
    getOrganisationBillingStateByOrgId(context.organisation.id),
  ]);

  const tokenAssignableMembers = (
    capabilities.canReadMembers ? members : tokenMembers
  ).map((member) => ({
    userId: member.user.id,
    name: member.user.name,
    username: member.user.username,
    email: member.user.email,
    roleName: member.role.name,
  }));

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
    maxSeats: billingState?.maxSeats ?? context.organisation.maxSeats,
  });

  const assignableRoles = roles.filter((role) => role.name !== ORG_ROLE_OWNER);

  return data({
    organisation: context.organisation,
    currentUserId: context.userId,
    isSuperadmin: context.isSuperadmin,
    membership: context.membership
      ? {
          id: context.membership.id,
          roleName: context.membership.role.name,
        }
      : null,
    ...capabilities,
    seats,
    members,
    tokenAssignableMembers,
    roles: roles.map((role) => ({
      ...role,
      isSystem: isOrgSystemRole(role.name),
    })),
    assignableRoles,
    permissions,
    invites,
    apiTokens,
  });
}

export async function action({ request, params }: Route.ActionArgs) {
  const slug = params.slug;
  invariantResponse(slug, "Organisation slug required", { status: 400 });
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const intent = String(formData.get("intent") || "");

  switch (intent) {
    case "invite-member":
      return inviteMemberAction({ request, slug, formData });
    case "change-member-role":
      return changeMemberRoleAction({ request, slug, formData });
    case "revoke-invite":
      return revokeInviteAction({ request, slug, formData });
    case "create-role":
      return createRoleAction({ request, slug, formData });
    case "delete-role":
      return deleteRoleAction({ request, slug, formData });
    case "update-role-permissions":
      return updateRolePermissionsAction({ request, slug, formData });
    case "update-organisation":
      return updateOrganisationAction({ request, slug, formData });
    case "delete-member-data":
      return deleteMemberDataAction({ request, slug, formData });
    case "create-api-token":
      return createApiTokenAction({ request, slug, formData });
    case "revoke-api-token":
      return revokeApiTokenAction({ request, slug, formData });
    case "update-api-token-expiry":
      return updateApiTokenExpiryAction({ request, slug, formData });
    case "delete-api-token":
      return deleteApiTokenAction({ request, slug, formData });
    default:
      throw new Response(`Unknown intent: ${intent}`, { status: 400 });
  }
}

export const meta: Route.MetaFunction = ({ loaderData: routeData }) => [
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
  const defaultInviteRoleId =
    loaderData.assignableRoles.find((role) => role.name === ORG_ROLE_MEMBER)
      ?.id ??
    loaderData.assignableRoles[0]?.id ??
    "";

  const actionResult =
    actionData && "result" in actionData ? actionData.result : undefined;

  return (
    <div className="space-y-6">
      <Tabs defaultValue="members">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <TabsList>
            <TabsTrigger value="members">
              Members ({loaderData.seats.memberCount})
            </TabsTrigger>
            <TabsTrigger value="invites">
              Invites ({loaderData.seats.pendingInviteCount})
            </TabsTrigger>
            <TabsTrigger value="roles">Roles & permissions</TabsTrigger>
            {loaderData.canReadApiTokens || loaderData.canCreateApiToken ? (
              <TabsTrigger value="api-tokens">
                API Tokens ({loaderData.apiTokens.length})
              </TabsTrigger>
            ) : null}
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent className="mt-6 space-y-8" value="members">
          {loaderData.canReadMembers ? null : (
            <p className="text-muted-foreground text-sm">
              You need the <code>read:member</code> permission to view the
              member list.
            </p>
          )}
          {loaderData.canInvite ? (
            <InviteMemberSection
              actionResult={actionResult}
              assignableRoles={loaderData.assignableRoles}
              defaultInviteRoleId={defaultInviteRoleId}
              seats={loaderData.seats}
            />
          ) : null}

          {loaderData.canReadMembers ? (
            <MembersTableSection
              assignableRoles={loaderData.assignableRoles}
              canDeleteMemberData={loaderData.canDeleteMemberData}
              canUpdateMember={loaderData.canUpdateMember}
              members={loaderData.members}
            />
          ) : null}
        </TabsContent>

        <InvitesTabContent
          canDeleteInvite={loaderData.canDeleteInvite}
          canReadInvites={loaderData.canReadInvites}
          invites={loaderData.invites}
        />

        <RolesTabContent
          actionResult={actionResult}
          canCreateRole={loaderData.canCreateRole}
          canDeleteRole={loaderData.canDeleteRole}
          canManageRoles={loaderData.canManageRoles}
          canReadRoles={loaderData.canReadRoles}
          isSuperadmin={loaderData.isSuperadmin}
          membershipRoleName={loaderData.membership?.roleName ?? null}
          permissions={loaderData.permissions}
          roles={loaderData.roles}
        />

        {loaderData.canReadApiTokens || loaderData.canCreateApiToken ? (
          <ApiTokensTabContent
            apiTokens={loaderData.apiTokens}
            canCreateApiToken={loaderData.canCreateApiToken}
            canDeleteApiToken={loaderData.canDeleteApiToken}
            canReadApiTokens={loaderData.canReadApiTokens}
            canUpdateApiToken={loaderData.canUpdateApiToken}
            currentUserId={loaderData.currentUserId}
            members={loaderData.tokenAssignableMembers}
          />
        ) : null}

        <OrganisationSettingsTabContent
          actionResult={actionResult}
          canUpdateOrganisation={loaderData.canUpdateOrganisation}
          organisationName={loaderData.organisation.name}
        />
      </Tabs>
    </div>
  );
}

function InviteMemberSection({
  actionResult,
  assignableRoles,
  defaultInviteRoleId,
  seats,
}: {
  actionResult: SubmissionResult<string[]> | null | undefined;
  assignableRoles: Route.ComponentProps["loaderData"]["assignableRoles"];
  defaultInviteRoleId: string;
  seats: Route.ComponentProps["loaderData"]["seats"];
}) {
  const isPending = useIsPending();
  const [inviteForm, inviteFields] = useForm({
    id: "invite-member-form",
    constraint: getZodConstraint(InviteMemberSchema),
    lastResult: actionResult,
    onValidate({ formData }) {
      return parseWithZod(formData, { schema: InviteMemberSchema });
    },
    shouldRevalidate: "onBlur",
    defaultValue: {
      intent: "invite-member",
      email: "",
      roleId: defaultInviteRoleId,
    },
  });
  const roleControl = useInputControl(inviteFields.roleId);

  return (
    <section
      className="space-y-4 rounded-lg border bg-muted/20 p-6"
      id="invite-member"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-xl">Invite member</h2>
          <p className="text-muted-foreground text-sm">
            Send an email invite with Member or custom role access.
            {seats.isLimited
              ? ` ${seats.seatsUsed}/${seats.maxSeats} seats used.`
              : ""}
            {seats.isAtCapacity && seats.pendingInviteCount > 0
              ? " Re-inviting an address with a pending invite replaces it without using another seat."
              : ""}
          </p>
        </div>
        <Badge variant="outline">
          {seats.isAtCapacity ? "At capacity" : "Ready to invite"}
        </Badge>
      </div>
      <Form className="space-y-2" method="POST" {...getFormProps(inviteForm)}>
        <AuthenticityTokenInput />
        <input name="intent" type="hidden" value="invite-member" />
        <div className="flex w-full flex-wrap gap-3">
          <div className="w-full space-y-1.5 md:w-1/2">
            <Label htmlFor={inviteFields.email.id}>Email</Label>
            <Input
              {...getInputProps(inviteFields.email, { type: "email" })}
              placeholder="teammate@company.com"
            />
          </div>
          <div className="w-full space-y-1.5 md:w-1/3">
            <Label htmlFor={inviteFields.roleId.id}>Role</Label>
            <Select
              name={inviteFields.roleId.name}
              onOpenChange={(open) => {
                if (!open) {
                  roleControl.blur();
                }
              }}
              onValueChange={(value) => roleControl.change(value)}
              value={roleControl.value ?? defaultInviteRoleId}
            >
              <SelectTrigger
                aria-invalid={
                  Boolean(inviteFields.roleId.errors?.length) || undefined
                }
                className="w-full"
                id={inviteFields.roleId.id}
              >
                <SelectValue placeholder="Select a role" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {assignableRoles.map((role) => (
                    <SelectItem key={role.id} value={role.id}>
                      {formatOrgRoleLabel(role.name)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <StatusButton
            className="md:mb-1 md:self-end"
            disabled={
              isPending ||
              (seats.isAtCapacity && seats.pendingInviteCount === 0)
            }
            status={isPending ? "pending" : (inviteForm.status ?? "idle")}
            type="submit"
          >
            <div className="flex items-center gap-1">
              <UserPlus aria-hidden className="mr-2 h-4 w-4" />
              <span className="text-sm">Invite</span>
            </div>
          </StatusButton>
        </div>
        <div className="space-y-1">
          <ErrorList errors={inviteFields.email.errors} />
          <ErrorList errors={inviteFields.roleId.errors} />
          <ErrorList errors={inviteForm.errors} id={inviteForm.errorId} />
        </div>
      </Form>
    </section>
  );
}

function MembersTableSection({
  assignableRoles,
  canDeleteMemberData,
  canUpdateMember,
  members,
}: {
  assignableRoles: Route.ComponentProps["loaderData"]["assignableRoles"];
  canDeleteMemberData: boolean;
  canUpdateMember: boolean;
  members: Route.ComponentProps["loaderData"]["members"];
}) {
  const showActions = canUpdateMember || canDeleteMemberData;

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold text-xl">Team members</h2>
          <p className="text-muted-foreground text-sm">
            One Owner plus members and custom roles scoped to this organisation.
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
              {showActions ? (
                <TableHead className="text-right">Actions</TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => (
              <TableRow key={member.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <div
                      aria-hidden="true"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-muted font-medium text-xs"
                    >
                      {memberInitials(member.user.name, member.user.username)}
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
                {showActions ? (
                  <TableCell className="text-right">
                    {member.role.name === ORG_ROLE_OWNER ? (
                      <span className="text-muted-foreground text-xs">
                        Primary Owner
                      </span>
                    ) : (
                      <div className="flex items-center justify-end gap-2">
                        {canUpdateMember ? (
                          <MemberRoleMenu
                            memberId={member.id}
                            roles={assignableRoles}
                            selectedRoleId={member.role.id}
                          />
                        ) : null}
                        {canDeleteMemberData ? (
                          <DeleteMemberButton
                            memberId={member.id}
                            memberLabel={
                              member.user.name || member.user.username
                            }
                          />
                        ) : null}
                      </div>
                    )}
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function InvitesTabContent({
  canReadInvites,
  canDeleteInvite,
  invites,
}: {
  canReadInvites: boolean;
  canDeleteInvite: boolean;
  invites: Route.ComponentProps["loaderData"]["invites"];
}) {
  return (
    <TabsContent className="mt-6 space-y-4" value="invites">
      <div>
        <h2 className="font-semibold text-xl">Pending invites</h2>
        <p className="text-muted-foreground text-sm">
          Invites expire automatically. Revoke anytime before acceptance.
        </p>
      </div>
      {canReadInvites ? null : (
        <p className="text-muted-foreground text-sm">
          You need the <code>read:invite</code> permission to view invites.
        </p>
      )}
      {canReadInvites && invites.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No pending invites right now.
        </p>
      ) : null}
      {canReadInvites && invites.length > 0 ? (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Expires</TableHead>
                {canDeleteInvite ? (
                  <TableHead className="text-right">Actions</TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {invites.map((invite) => (
                <TableRow key={invite.id}>
                  <TableCell>{invite.email}</TableCell>
                  <TableCell>
                    <OrganisationRoleBadge roleName={invite.role.name} />
                  </TableCell>
                  <TableCell>
                    {new Date(invite.expiresAt).toLocaleDateString()}
                  </TableCell>
                  {canDeleteInvite ? (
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
  );
}

function RolesTabContent({
  actionResult,
  canCreateRole,
  canDeleteRole,
  canReadRoles,
  canManageRoles,
  isSuperadmin,
  membershipRoleName,
  roles,
  permissions,
}: {
  actionResult: SubmissionResult<string[]> | null | undefined;
  canCreateRole: boolean;
  canDeleteRole: boolean;
  canReadRoles: boolean;
  canManageRoles: boolean;
  isSuperadmin: boolean;
  membershipRoleName: string | null;
  roles: Route.ComponentProps["loaderData"]["roles"];
  permissions: Route.ComponentProps["loaderData"]["permissions"];
}) {
  const isPending = useIsPending();
  const [createRoleForm, createRoleFields] = useForm({
    id: "create-role-form",
    constraint: getZodConstraint(CreateOrganisationRoleSchema),
    lastResult: actionResult,
    onValidate({ formData }) {
      return parseWithZod(formData, { schema: CreateOrganisationRoleSchema });
    },
    shouldRevalidate: "onBlur",
    defaultValue: {
      intent: "create-role",
      name: "",
      description: "",
    },
  });

  return (
    <TabsContent className="mt-6 space-y-6" value="roles">
      <div>
        <h2 className="font-semibold text-xl">Roles & permissions</h2>
        <p className="text-muted-foreground text-sm">
          Manage permissions across organisation resources and notes, or create
          custom tenant-scoped roles.
        </p>
      </div>

      {canCreateRole ? (
        <section className="space-y-4 rounded-lg border bg-muted/20 p-5">
          <div>
            <h3 className="font-medium text-base">Create custom role</h3>
            <p className="text-muted-foreground text-xs">
              Custom roles can be assigned when inviting or editing members,
              with permissions toggled below.
            </p>
          </div>
          <Form
            className="space-y-3"
            method="POST"
            {...getFormProps(createRoleForm)}
          >
            <AuthenticityTokenInput />
            <input name="intent" type="hidden" value="create-role" />
            <div className="flex flex-col gap-3 md:flex-row md:items-end">
              <div className="w-full space-y-1.5 md:w-56">
                <Label htmlFor={createRoleFields.name.id}>Role name</Label>
                <Input
                  {...getInputProps(createRoleFields.name, { type: "text" })}
                  placeholder="e.g. editor"
                />
              </div>
              <div className="w-full flex-1 space-y-1.5">
                <Label htmlFor={createRoleFields.description.id}>
                  Description (optional)
                </Label>
                <Input
                  {...getInputProps(createRoleFields.description, {
                    type: "text",
                  })}
                  placeholder="Can read members and manage team notes"
                />
              </div>
              <StatusButton
                className="w-full shrink-0 whitespace-nowrap md:w-auto"
                disabled={isPending}
                status={
                  isPending ? "pending" : (createRoleForm.status ?? "idle")
                }
                type="submit"
              >
                <div className="flex items-center gap-1">
                  <Plus aria-hidden className="mr-2 h-4 w-4" />
                  <span>Create role</span>
                </div>
              </StatusButton>
            </div>
            <div className="space-y-1">
              <ErrorList errors={createRoleFields.name.errors} />
              <ErrorList errors={createRoleFields.description.errors} />
              <ErrorList
                errors={createRoleForm.errors}
                id={createRoleForm.errorId}
              />
            </div>
          </Form>
        </section>
      ) : null}

      {canReadRoles ? null : (
        <p className="text-muted-foreground text-sm">
          You need the <code>read:role</code> permission to view role accesses.
        </p>
      )}
      {canManageRoles ? null : canReadRoles ? (
        <p className="text-muted-foreground text-sm">
          You need the <code>update:role</code> permission to edit role
          accesses.
        </p>
      ) : null}
      <div className="space-y-6">
        {canReadRoles
          ? roles.map((role) => (
              <RolePermissionsCard
                canDeleteRole={canDeleteRole}
                canManageRoles={canManageRoles}
                isSuperadmin={isSuperadmin}
                key={role.id}
                membershipRoleName={membershipRoleName}
                permissions={permissions}
                role={role}
              />
            ))
          : null}
      </div>
    </TabsContent>
  );
}

function RolePermissionsCard({
  role,
  permissions,
  canManageRoles,
  canDeleteRole,
  isSuperadmin,
  membershipRoleName,
}: {
  role: Route.ComponentProps["loaderData"]["roles"][number];
  permissions: Route.ComponentProps["loaderData"]["permissions"];
  canManageRoles: boolean;
  canDeleteRole: boolean;
  isSuperadmin: boolean;
  membershipRoleName: string | null;
}) {
  const fetcher = useFetcher();
  const isSaving = fetcher.state !== "idle";
  const savedIds = useMemo(
    () => new Set(role.permissions.map((permission) => permission.id)),
    [role.permissions]
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(savedIds)
  );

  useEffect(() => {
    setSelectedIds(new Set(savedIds));
  }, [savedIds]);

  const isOwnerRestricted =
    role.name === ORG_ROLE_OWNER &&
    !isSuperadmin &&
    membershipRoleName !== ORG_ROLE_OWNER;
  const inUse =
    role._count.organisationMembers > 0 || role._count.organisationInvites > 0;
  const canEditRole = canManageRoles && !isOwnerRestricted;
  const hasChanges =
    selectedIds.size !== savedIds.size ||
    [...selectedIds].some((id) => !savedIds.has(id));

  const togglePermission = (permissionId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(permissionId)) {
        next.delete(permissionId);
      } else {
        next.add(permissionId);
      }
      return next;
    });
  };

  return (
    <section className="space-y-3 rounded-lg border p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
        <div className="flex items-center gap-2">
          {role.isSystem ? (
            <Badge variant="outline">System</Badge>
          ) : (
            <>
              <Badge variant="secondary">Custom</Badge>
              {canDeleteRole ? (
                <DeleteRoleButton disabled={inUse} roleId={role.id} />
              ) : null}
            </>
          )}
        </div>
      </div>

      <fetcher.Form className="space-y-4" method="POST">
        <AuthenticityTokenInput />
        <input name="intent" type="hidden" value="update-role-permissions" />
        <input name="roleId" type="hidden" value={role.id} />
        {[...selectedIds].map((permissionId) => (
          <input
            key={permissionId}
            name="permissionIds"
            type="hidden"
            value={permissionId}
          />
        ))}

        <div className="grid gap-2 md:grid-cols-2">
          {permissions.map((permission) => {
            const label = `${permission.action}:${permission.entity}`;
            const isLockedOwnerCorePermission =
              role.name === ORG_ROLE_OWNER &&
              permission.entity === "role" &&
              (permission.action === "read" || permission.action === "update");
            const checked =
              isLockedOwnerCorePermission || selectedIds.has(permission.id);
            const checkboxDisabled =
              !canEditRole || isLockedOwnerCorePermission || isSaving;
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
                <input
                  checked={checked}
                  className="size-4 accent-primary"
                  disabled={checkboxDisabled}
                  id={`${role.id}-${permission.id}`}
                  onChange={() => togglePermission(permission.id)}
                  type="checkbox"
                />
              </label>
            );
          })}
        </div>

        {canEditRole ? (
          <div className="flex items-center justify-end gap-3 border-border/60 border-t pt-3">
            {hasChanges ? (
              <span className="text-muted-foreground text-xs">
                Unsaved permission changes
              </span>
            ) : null}
            <StatusButton
              disabled={!hasChanges || isSaving}
              size="sm"
              status={isSaving ? "pending" : "idle"}
              type="submit"
            >
              Save permissions
            </StatusButton>
          </div>
        ) : null}
      </fetcher.Form>
    </section>
  );
}

function DeleteRoleButton({
  roleId,
  disabled,
}: {
  roleId: string;
  disabled: boolean;
}) {
  const fetcher = useFetcher();
  const dc = useDoubleCheck();
  return (
    <fetcher.Form method="POST">
      <AuthenticityTokenInput />
      <input name="intent" type="hidden" value="delete-role" />
      <input name="roleId" type="hidden" value={roleId} />
      <Button
        disabled={disabled || fetcher.state !== "idle"}
        size="sm"
        title={
          disabled ? "Reassign members before deleting this role" : undefined
        }
        type="submit"
        variant={dc.doubleCheck ? "destructive" : "outline"}
        {...dc.getButtonProps()}
      >
        <Trash2 aria-hidden className="mr-1.5 h-3.5 w-3.5" />
        {dc.doubleCheck ? "Confirm delete" : "Delete role"}
      </Button>
    </fetcher.Form>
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
  const csrfToken = useAuthenticityToken();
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
                  csrf: csrfToken,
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

function DeleteMemberButton({
  memberId,
  memberLabel,
}: {
  memberId: string;
  memberLabel: string;
}) {
  const fetcher = useFetcher();
  const dc = useDoubleCheck();
  return (
    <fetcher.Form method="POST">
      <AuthenticityTokenInput />
      <input name="intent" type="hidden" value="delete-member-data" />
      <input name="memberId" type="hidden" value={memberId} />
      <Button
        aria-label={
          dc.doubleCheck
            ? `Confirm delete user data for ${memberLabel}`
            : `Delete user data for ${memberLabel}`
        }
        disabled={fetcher.state !== "idle"}
        size="sm"
        type="submit"
        variant={dc.doubleCheck ? "destructive" : "outline"}
        {...dc.getButtonProps()}
      >
        <Trash2 aria-hidden className="mr-1.5 h-3.5 w-3.5" />
        {dc.doubleCheck ? "Confirm delete" : "Delete user data"}
      </Button>
    </fetcher.Form>
  );
}

function RevokeInviteButton({ inviteId }: { inviteId: string }) {
  const fetcher = useFetcher();
  const dc = useDoubleCheck();
  return (
    <fetcher.Form method="POST">
      <AuthenticityTokenInput />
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

function OrganisationSettingsTabContent({
  actionResult,
  canUpdateOrganisation,
  organisationName,
}: {
  actionResult: SubmissionResult<string[]> | null | undefined;
  canUpdateOrganisation: boolean;
  organisationName: string;
}) {
  const isPending = useIsPending();
  const [settingsForm, settingsFields] = useForm({
    id: "update-organisation-form",
    constraint: getZodConstraint(UpdateOrganisationSchema),
    lastResult: actionResult,
    onValidate({ formData }) {
      return parseWithZod(formData, { schema: UpdateOrganisationSchema });
    },
    shouldRevalidate: "onBlur",
    defaultValue: {
      intent: "update-organisation",
      name: organisationName,
    },
  });

  return (
    <TabsContent className="mt-6 space-y-6" value="settings">
      {canUpdateOrganisation ? (
        <section className="space-y-4 rounded-lg border bg-muted/20 p-6">
          <div>
            <h2 className="font-semibold text-xl">Organisation settings</h2>
            <p className="text-muted-foreground text-sm">
              Update your organisation&apos;s display name.
            </p>
          </div>
          <Form
            className="max-w-md space-y-4"
            method="POST"
            {...getFormProps(settingsForm)}
          >
            <AuthenticityTokenInput />
            <input name="intent" type="hidden" value="update-organisation" />
            <div className="space-y-2">
              <Label htmlFor={settingsFields.name.id}>Organisation name</Label>
              <Input
                {...getInputProps(settingsFields.name, { type: "text" })}
              />
              <ErrorList errors={settingsFields.name.errors} />
            </div>
            <ErrorList errors={settingsForm.errors} id={settingsForm.errorId} />
            <StatusButton
              disabled={isPending}
              status={isPending ? "pending" : (settingsForm.status ?? "idle")}
              type="submit"
            >
              Save changes
            </StatusButton>
          </Form>
        </section>
      ) : (
        <section className="space-y-3 rounded-lg border bg-muted/20 p-6">
          <div>
            <h2 className="font-semibold text-xl">Organisation settings</h2>
            <p className="text-muted-foreground text-sm">
              Only the organisation Owner can update organisation settings.
            </p>
          </div>
          <div className="max-w-md space-y-1">
            <p className="font-medium text-sm">Organisation name</p>
            <p className="rounded-md border bg-background px-3 py-2 text-muted-foreground text-sm">
              {organisationName}
            </p>
          </div>
        </section>
      )}
    </TabsContent>
  );
}

interface CreatedApiTokenResult {
  expiresAt: string | null;
  id: string;
  name: string;
  token: string;
  tokenPrefix: string;
  user: {
    email: string;
    id: string;
    name: string | null;
    username: string;
  };
}

function ApiTokensTabContent({
  apiTokens,
  canCreateApiToken,
  canDeleteApiToken,
  canReadApiTokens,
  canUpdateApiToken,
  currentUserId,
  members,
}: {
  apiTokens: Route.ComponentProps["loaderData"]["apiTokens"];
  canCreateApiToken: boolean;
  canDeleteApiToken: boolean;
  canReadApiTokens: boolean;
  canUpdateApiToken: boolean;
  currentUserId: string;
  members: Route.ComponentProps["loaderData"]["tokenAssignableMembers"];
}) {
  return (
    <TabsContent className="mt-6 space-y-6" value="api-tokens">
      <div>
        <h2 className="font-semibold text-xl">API Tokens</h2>
        <p className="text-muted-foreground text-sm">
          Create and manage Bearer API tokens for MCP clients. Each token is
          mapped to an organisation member or Owner and inherits their
          permissions.
        </p>
      </div>

      {canCreateApiToken ? (
        <CreateApiTokenSection
          currentUserId={currentUserId}
          members={members}
        />
      ) : null}

      {canReadApiTokens ? (
        <ApiTokensTableSection
          apiTokens={apiTokens}
          canDeleteApiToken={canDeleteApiToken}
          canUpdateApiToken={canUpdateApiToken}
        />
      ) : (
        <p className="text-muted-foreground text-sm">
          You need the <code>read:api_token</code> permission to view API
          tokens.
        </p>
      )}
    </TabsContent>
  );
}

function CreateApiTokenSection({
  currentUserId,
  members,
}: {
  currentUserId: string;
  members: Route.ComponentProps["loaderData"]["tokenAssignableMembers"];
}) {
  const fetcher = useFetcher<{
    createdToken?: CreatedApiTokenResult;
    result?: SubmissionResult<string[]>;
  }>();
  const isSubmitting = fetcher.state !== "idle";
  const defaultUserId =
    members.find((m) => m.userId === currentUserId)?.userId ??
    members[0]?.userId ??
    "";

  const [tokenForm, tokenFields] = useForm({
    id: "create-api-token-form",
    constraint: getZodConstraint(CreateApiTokenSchema),
    lastResult: fetcher.data?.result,
    onValidate({ formData }) {
      return parseWithZod(formData, { schema: CreateApiTokenSchema });
    },
    shouldRevalidate: "onBlur",
    defaultValue: {
      intent: "create-api-token",
      name: "",
      userId: defaultUserId,
      expiresAt: "",
    },
  });
  const userControl = useInputControl(tokenFields.userId);
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-lg border bg-muted/20 p-6">
        <div>
          <h3 className="font-semibold text-lg">Create API token</h3>
          <p className="text-muted-foreground text-xs">
            Assign the token to yourself or any member of your organisation,
            with an optional expiry date.
          </p>
        </div>
        <fetcher.Form
          className="space-y-3"
          method="POST"
          {...getFormProps(tokenForm)}
        >
          <AuthenticityTokenInput />
          <input name="intent" type="hidden" value="create-api-token" />
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor={tokenFields.name.id}>Token name</Label>
              <Input
                {...getInputProps(tokenFields.name, { type: "text" })}
                placeholder="e.g. cursor-mcp"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={tokenFields.userId.id}>Mapped user</Label>
              <Select
                name={tokenFields.userId.name}
                onOpenChange={(open) => {
                  if (!open) {
                    userControl.blur();
                  }
                }}
                onValueChange={(value) => userControl.change(value)}
                value={userControl.value ?? defaultUserId}
              >
                <SelectTrigger
                  aria-invalid={
                    Boolean(tokenFields.userId.errors?.length) || undefined
                  }
                  className="w-full"
                  id={tokenFields.userId.id}
                >
                  <SelectValue placeholder="Select a member" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {members.map((member) => (
                      <SelectItem key={member.userId} value={member.userId}>
                        {member.name || member.username} ({member.email}) ·{" "}
                        {formatOrgRoleLabel(member.roleName)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={tokenFields.expiresAt.id}>
                Expiry date (optional)
              </Label>
              <Input
                {...getInputProps(tokenFields.expiresAt, { type: "date" })}
                min={todayIso}
              />
            </div>
          </div>
          <div className="space-y-1">
            <ErrorList errors={tokenFields.name.errors} />
            <ErrorList errors={tokenFields.userId.errors} />
            <ErrorList errors={tokenFields.expiresAt.errors} />
            <ErrorList errors={tokenForm.errors} id={tokenForm.errorId} />
          </div>
          <StatusButton
            disabled={isSubmitting || members.length === 0}
            status={isSubmitting ? "pending" : (tokenForm.status ?? "idle")}
            type="submit"
          >
            <div className="flex items-center gap-1.5">
              <KeyRound aria-hidden className="h-4 w-4" />
              <span>Create API token</span>
            </div>
          </StatusButton>
        </fetcher.Form>
      </section>

      {fetcher.data?.createdToken ? (
        <CreatedTokenBanner createdToken={fetcher.data.createdToken} />
      ) : null}
    </div>
  );
}

function CreatedTokenBanner({
  createdToken,
}: {
  createdToken: CreatedApiTokenResult;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(createdToken.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-4"
      role="status"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold text-sm">
            Token &ldquo;{createdToken.name}&rdquo; created for{" "}
            {createdToken.user.name || createdToken.user.username} (
            {createdToken.user.email})
          </p>
          <p className="text-muted-foreground text-xs">
            Copy this token now — for security, it will never be shown again.
            {createdToken.expiresAt
              ? ` Expires on ${new Date(createdToken.expiresAt).toLocaleDateString()}.`
              : " No expiration date."}
          </p>
        </div>
        <Button
          onClick={handleCopy}
          size="sm"
          type="button"
          variant="secondary"
        >
          {copied ? (
            <>
              <Check aria-hidden className="mr-1.5 h-3.5 w-3.5" />
              Copied
            </>
          ) : (
            <>
              <Copy aria-hidden className="mr-1.5 h-3.5 w-3.5" />
              Copy token
            </>
          )}
        </Button>
      </div>
      <code className="block overflow-x-auto rounded border bg-background px-3 py-2 font-mono text-xs">
        {createdToken.token}
      </code>
    </div>
  );
}

function getTokenStatus(token: {
  revokedAt: Date | string | null;
  expiresAt: Date | string | null;
}) {
  if (token.revokedAt) {
    return { label: "Revoked", variant: "destructive" as const };
  }
  if (token.expiresAt && new Date(token.expiresAt).getTime() <= Date.now()) {
    return { label: "Expired", variant: "secondary" as const };
  }
  return { label: "Active", variant: "default" as const };
}

function ApiTokensTableSection({
  apiTokens,
  canDeleteApiToken,
  canUpdateApiToken,
}: {
  apiTokens: Route.ComponentProps["loaderData"]["apiTokens"];
  canDeleteApiToken: boolean;
  canUpdateApiToken: boolean;
}) {
  const showActions = canUpdateApiToken || canDeleteApiToken;

  if (apiTokens.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No API tokens created for this organisation yet.
      </p>
    );
  }

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Token</TableHead>
            <TableHead>Mapped user</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Expiry</TableHead>
            <TableHead>Revoked / Usage</TableHead>
            {showActions ? (
              <TableHead className="text-right">Actions</TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {apiTokens.map((token) => {
            const status = getTokenStatus(token);
            const roleName =
              token.user.organisationMemberships[0]?.role.name ?? "member";
            return (
              <TableRow key={token.id}>
                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-medium">{token.name}</span>
                    <code className="text-muted-foreground text-xs">
                      {token.tokenPrefix}…
                    </code>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-sm">
                        {token.user.name || token.user.username}
                      </span>
                      <OrganisationRoleBadge roleName={roleName} />
                    </div>
                    <span className="text-muted-foreground text-xs">
                      {token.user.email}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={status.variant}>{status.label}</Badge>
                </TableCell>
                <TableCell>
                  <ApiTokenExpiryCell
                    canUpdateApiToken={canUpdateApiToken}
                    expiresAt={token.expiresAt}
                    isRevoked={Boolean(token.revokedAt)}
                    tokenId={token.id}
                  />
                </TableCell>
                <TableCell className="text-xs">
                  <div className="flex flex-col gap-0.5">
                    <span>
                      {token.revokedAt
                        ? `Revoked ${new Date(token.revokedAt).toLocaleString()}`
                        : "Not revoked"}
                    </span>
                    <span className="text-muted-foreground">
                      {token.lastUsedAt
                        ? `Last used ${new Date(token.lastUsedAt).toLocaleString()}`
                        : "Never used"}
                    </span>
                  </div>
                </TableCell>
                {showActions ? (
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      {canUpdateApiToken && !token.revokedAt ? (
                        <RevokeApiTokenButton
                          tokenId={token.id}
                          tokenName={token.name}
                        />
                      ) : null}
                      {canDeleteApiToken ? (
                        <DeleteApiTokenButton
                          tokenId={token.id}
                          tokenName={token.name}
                        />
                      ) : null}
                    </div>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function ApiTokenExpiryCell({
  tokenId,
  expiresAt,
  isRevoked,
  canUpdateApiToken,
}: {
  tokenId: string;
  expiresAt: Date | string | null;
  isRevoked: boolean;
  canUpdateApiToken: boolean;
}) {
  const fetcher = useFetcher<{ result?: SubmissionResult<string[]> }>();
  const initialDate = expiresAt
    ? new Date(expiresAt).toISOString().slice(0, 10)
    : "";
  const [dateValue, setDateValue] = useState(initialDate);

  useEffect(() => {
    setDateValue(
      expiresAt ? new Date(expiresAt).toISOString().slice(0, 10) : ""
    );
  }, [expiresAt]);

  if (!canUpdateApiToken || isRevoked) {
    return (
      <span className="text-sm">
        {expiresAt ? new Date(expiresAt).toLocaleDateString() : "Never"}
      </span>
    );
  }

  const isDirty = dateValue !== initialDate;
  const isSaving = fetcher.state !== "idle";
  const todayIso = new Date().toISOString().slice(0, 10);
  const inputId = `token-expiry-${tokenId}`;
  const errorMessages =
    fetcher.data?.result?.error?.expiresAt ?? fetcher.data?.result?.error?.[""];

  return (
    <fetcher.Form className="space-y-1" method="POST">
      <AuthenticityTokenInput />
      <input name="intent" type="hidden" value="update-api-token-expiry" />
      <input name="tokenId" type="hidden" value={tokenId} />
      <div className="flex items-center gap-1.5">
        <Label className="sr-only" htmlFor={inputId}>
          Token expiry date
        </Label>
        <Input
          className="h-8 w-36 text-xs"
          id={inputId}
          min={todayIso}
          name="expiresAt"
          onChange={(event) => setDateValue(event.target.value)}
          type="date"
          value={dateValue}
        />
        {isDirty ? (
          <Button disabled={isSaving} size="sm" type="submit" variant="outline">
            Save
          </Button>
        ) : null}
      </div>
      {expiresAt ? null : (
        <p className="text-muted-foreground text-xs">Never expires</p>
      )}
      {errorMessages ? <ErrorList errors={errorMessages} /> : null}
    </fetcher.Form>
  );
}

function RevokeApiTokenButton({
  tokenId,
  tokenName,
}: {
  tokenId: string;
  tokenName: string;
}) {
  const fetcher = useFetcher();
  const dc = useDoubleCheck();
  return (
    <fetcher.Form method="POST">
      <AuthenticityTokenInput />
      <input name="intent" type="hidden" value="revoke-api-token" />
      <input name="tokenId" type="hidden" value={tokenId} />
      <Button
        aria-label={
          dc.doubleCheck
            ? `Confirm revoke token ${tokenName}`
            : `Revoke token ${tokenName}`
        }
        disabled={fetcher.state !== "idle"}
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

function DeleteApiTokenButton({
  tokenId,
  tokenName,
}: {
  tokenId: string;
  tokenName: string;
}) {
  const fetcher = useFetcher();
  const dc = useDoubleCheck();
  return (
    <fetcher.Form method="POST">
      <AuthenticityTokenInput />
      <input name="intent" type="hidden" value="delete-api-token" />
      <input name="tokenId" type="hidden" value={tokenId} />
      <Button
        aria-label={
          dc.doubleCheck
            ? `Confirm delete token ${tokenName}`
            : `Delete token ${tokenName}`
        }
        disabled={fetcher.state !== "idle"}
        size="sm"
        type="submit"
        variant={dc.doubleCheck ? "destructive" : "ghost"}
        {...dc.getButtonProps()}
      >
        <Trash2 aria-hidden className="mr-1 h-3.5 w-3.5" />
        {dc.doubleCheck ? "Confirm delete" : "Delete"}
      </Button>
    </fetcher.Form>
  );
}
