import { invariantResponse } from "@epic-web/invariant";
import {
  type ColumnDef,
  type ColumnFiltersState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable,
  type VisibilityState,
} from "@tanstack/react-table";
import {
  ArrowUpDown,
  Ban,
  CheckCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  XCircle,
} from "lucide-react";
import type { Prisma, User } from "prisma/generated/client";
import { useEffect, useState } from "react";
import {
  type ActionFunctionArgs,
  data,
  Form,
  Link,
  type LoaderFunctionArgs,
  redirect,
  useLoaderData,
  useSearchParams,
} from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import { SearchBar } from "~/components/layout/search-bar";
import { OrganisationRoleBadge } from "~/components/organisation/role-badge";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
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
import { userIdContext } from "~/context";
import { trackEvent, userIsSuperadmin } from "~/lib/analytics.server";
import { getOwnedOrganisationForUser } from "~/lib/auth/organisation.server";
import { validateCSRF } from "~/lib/csrf.server";
import { prisma } from "~/lib/db.server";
import { cancelSubscription } from "~/lib/payment.server";
import { redirectWithToast } from "~/lib/toast.server";
import { getReferrerRoute, useDoubleCheck } from "~/lib/utils";
import {
  requireActivePlanMiddleware,
  requireUserMiddleware,
} from "~/middleware.server";

export const middleware = [requireUserMiddleware, requireActivePlanMiddleware];

export async function loader({ request, context }: LoaderFunctionArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const ownedMembership = await getOwnedOrganisationForUser(userId);
  if (!ownedMembership) {
    if (await userIsSuperadmin(userId)) {
      throw redirect("/superadmin/organizations");
    }
    throw redirect("/");
  }

  const organisationId = ownedMembership.organisation.id;
  const url = new URL(request.url);
  const search = url.searchParams.get("search") || "";
  const status = url.searchParams.get("status") || "all";
  const plan = url.searchParams.get("plan") || "all";
  const rawSort = url.searchParams.get("sort") || "createdAt";
  const sort =
    rawSort === "username" ||
    rawSort === "email" ||
    rawSort === "active" ||
    rawSort === "createdAt"
      ? rawSort
      : "createdAt";
  const order = url.searchParams.get("order") === "asc" ? "asc" : "desc";
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const limit = 5;
  const skip = (page - 1) * limit;

  const where: Prisma.UserWhereInput = {
    id: { not: userId },
    organisationMemberships: {
      some: { organisationId },
    },
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { username: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(status === "all" ? {} : { active: status === "active" }),
    ...(plan === "all"
      ? {}
      : {
          subscription: {
            plan: {
              name: plan,
            },
          },
        }),
  };

  const [users, total, plans] = await Promise.all([
    prisma.user.findMany({
      where,
      include: {
        password: { select: { userId: true } },
        connections: { select: { providerName: true } },
        passkey: { select: { id: true } },
        organisationMemberships: {
          where: { organisationId },
          take: 1,
          select: { role: { select: { name: true } } },
        },
        subscription: {
          select: {
            status: true,
            plan: { select: { name: true } },
            price: { select: { interval: true, amount: true, currency: true } },
          },
        },
      },
      orderBy: { [sort]: order },
      take: limit,
      skip,
    }),
    prisma.user.count({ where }),
    prisma.plan.findMany({ select: { name: true } }),
  ]);

  return data({
    organisation: ownedMembership.organisation,
    users,
    total,
    page,
    limit,
    search,
    status,
    plan,
    plans,
  });
}

export async function action({ request, context }: ActionFunctionArgs) {
  const userId = context.get(userIdContext) as string;
  invariantResponse(Boolean(userId), "Unauthorized", { status: 401 });

  const ownedMembership = await getOwnedOrganisationForUser(userId);
  invariantResponse(ownedMembership, "Unauthorized", { status: 403 });

  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  const intent = formData.get("intent");
  const returnTo = getReferrerRoute(request, "/admin/dashboard");
  const targetUserId = formData.get("userId") as string;

  invariantResponse(targetUserId, "User ID required", { status: 400 });

  // Strict tenant boundary: an organisation owner can only act on members of their own org.
  const targetMembership = await prisma.organisationMember.findUnique({
    where: {
      userId_organisationId: {
        userId: targetUserId,
        organisationId: ownedMembership.organisation.id,
      },
    },
    select: { id: true },
  });
  invariantResponse(
    targetMembership,
    "Forbidden: user does not belong to your organisation",
    { status: 403 }
  );

  if (intent === "ban") {
    if (targetUserId === userId) {
      return redirectWithToast(returnTo, {
        type: "error",
        title: "Action blocked",
        description: "You cannot ban your own account.",
      });
    }

    await prisma.user.update({
      where: { id: targetUserId },
      data: { active: false },
    });

    const subscription = await prisma.subscription.findUnique({
      where: { userId: targetUserId },
    });

    if (subscription && subscription.status === "active") {
      await cancelSubscription(subscription.id);
    }

    await trackEvent({
      type: "admin.user.banned",
      userId,
      organisationId: ownedMembership.organisation.id,
      metadata: { targetUserId },
    });

    return redirectWithToast(returnTo, {
      type: "success",
      title: "Member Deactivated",
      description: "User has been deactivated and subscription cancelled.",
    });
  }

  if (intent === "unban") {
    await prisma.user.update({
      where: { id: targetUserId },
      data: { active: true },
    });

    await trackEvent({
      type: "admin.user.unbanned",
      userId,
      organisationId: ownedMembership.organisation.id,
      metadata: { targetUserId },
    });

    return redirectWithToast(returnTo, {
      type: "success",
      title: "Member Reactivated",
      description: "User has been reactivated.",
    });
  }

  return redirect(returnTo);
}

export type UserData = User & {
  password: { userId: string } | null;
  connections: { providerName: string }[];
  passkey: { id: string }[];
  organisationMemberships: { role: { name: string } }[];
  subscription: {
    status: string;
    plan: { name: string };
    price: { amount: number; currency: string; interval: string };
  } | null;
};

export const columns: ColumnDef<UserData>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        aria-label="Select all"
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() && "indeterminate")
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        aria-label="Select row"
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    accessorKey: "username",
    header: "User",
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium">{row.original.username}</span>
        <span className="text-muted-foreground text-xs">
          {row.original.email}
        </span>
      </div>
    ),
  },
  {
    id: "orgRole",
    header: "Role",
    cell: ({ row }) => {
      const roleName =
        row.original.organisationMemberships[0]?.role.name ?? "member";
      return <OrganisationRoleBadge roleName={roleName} />;
    },
  },
  {
    id: "loginMethods",
    header: "Sign In Method",
    cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">
        {row.original.password && <Badge>Password</Badge>}
        {row.original.passkey.length > 0 && <Badge>Passkey</Badge>}
        {row.original.connections.map((c) => (
          <Badge key={c.providerName}>{c.providerName}</Badge>
        ))}
      </div>
    ),
  },
  {
    accessorKey: "createdAt",
    header: ({ column }) => (
      <Button
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        type="button"
        variant="ghost"
      >
        Joined
        <ArrowUpDown className="ml-2 h-4 w-4" />
      </Button>
    ),
    cell: ({ row }) => new Date(row.original.createdAt).toLocaleDateString(),
  },
  {
    accessorKey: "active",
    header: "Status",
    cell: ({ row }) => (
      <Badge variant={row.original.active ? "default" : "secondary"}>
        {row.original.active ? "Active" : "Inactive"}
      </Badge>
    ),
  },
  {
    id: "plan",
    header: "Current Plan",
    cell: ({ row }) => {
      const sub = row.original.subscription;
      if (!sub)
        return <span className="text-muted-foreground text-sm">None</span>;
      return (
        <div className="flex flex-col">
          <span className="font-medium">{sub.plan.name}</span>
          <span className="text-muted-foreground text-xs">
            {(sub.price.amount / 100).toLocaleString("en-US", {
              style: "currency",
              currency: sub.price.currency,
            })}
            /{sub.price.interval}
          </span>
        </div>
      );
    },
  },
  {
    id: "subscriptionStatus",
    header: "Subscription",
    cell: ({ row }) => {
      const sub = row.original.subscription;
      if (!sub) return <Badge variant="secondary">Inactive</Badge>;
      return (
        <Badge variant={sub.status === "active" ? "default" : "secondary"}>
          {sub.status}
        </Badge>
      );
    },
  },
  {
    id: "actions",
    header: "Actions",
    cell: ({ row }) => <UserActions user={row.original} />,
  },
];

export default function AdminUsersRoute() {
  const { organisation, users, total, page, limit, status, plan, plans } =
    useLoaderData<typeof loader>();
  const [searchParams, setSearchParams] = useSearchParams();
  const totalPages = Math.ceil(total / limit);

  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = useState({});

  const table = useReactTable({
    data: users,
    columns,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    manualPagination: true,
    pageCount: totalPages,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      rowSelection,
      pagination: { pageIndex: page - 1, pageSize: limit },
    },
  });

  useEffect(() => {
    if (sorting.length > 0) {
      const sort = sorting[0];
      const newParams = new URLSearchParams(searchParams);
      newParams.set("sort", sort.id);
      newParams.set("order", sort.desc ? "desc" : "asc");
      setSearchParams(newParams);
    }
  }, [sorting, searchParams, setSearchParams]);

  return (
    <div className="container mx-auto py-10">
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-muted-foreground text-xs uppercase tracking-wider">
            {organisation.name} · Owner
          </p>
          <h1 className="font-bold text-3xl tracking-tight">
            Organisation User Management
          </h1>
          <p className="mt-2 text-muted-foreground">
            Manage members belonging to {organisation.name}. Other organisations
            stay isolated.
          </p>
        </div>
        <Link
          className={buttonVariants({ variant: "outline" })}
          to={`/organisation/${organisation.slug}/dashboard`}
        >
          Manage roles & invites
        </Link>
      </div>

      <div className="mb-4 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <SearchBar
          action="/admin/dashboard"
          autoFocus
          autoSubmit
          status="idle"
        />
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="capitalize" type="button" variant="outline">
                Status: {status === "all" ? "All" : status}{" "}
                <ChevronDown className="ml-2 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuCheckboxItem
                checked={status === "all"}
                onCheckedChange={() => {
                  const newParams = new URLSearchParams(searchParams);
                  newParams.set("status", "all");
                  newParams.set("page", "1");
                  setSearchParams(newParams);
                }}
              >
                All Status
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={status === "active"}
                onCheckedChange={() => {
                  const newParams = new URLSearchParams(searchParams);
                  newParams.set("status", "active");
                  newParams.set("page", "1");
                  setSearchParams(newParams);
                }}
              >
                Active
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={status === "inactive"}
                onCheckedChange={() => {
                  const newParams = new URLSearchParams(searchParams);
                  newParams.set("status", "inactive");
                  newParams.set("page", "1");
                  setSearchParams(newParams);
                }}
              >
                Inactive
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="capitalize" type="button" variant="outline">
                Plan: {plan === "all" ? "All" : plan}{" "}
                <ChevronDown className="ml-2 h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuCheckboxItem
                checked={plan === "all"}
                onCheckedChange={() => {
                  const newParams = new URLSearchParams(searchParams);
                  newParams.set("plan", "all");
                  newParams.set("page", "1");
                  setSearchParams(newParams);
                }}
              >
                All Plans
              </DropdownMenuCheckboxItem>
              {plans.map((p) => (
                <DropdownMenuCheckboxItem
                  checked={plan === p.name}
                  key={p.name}
                  onCheckedChange={() => {
                    const newParams = new URLSearchParams(searchParams);
                    newParams.set("plan", p.name);
                    newParams.set("page", "1");
                    setSearchParams(newParams);
                  }}
                >
                  {p.name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="ml-auto" type="button" variant="outline">
              Columns <ChevronDown className="ml-2 h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {table
              .getAllColumns()
              .filter((column) => column.getCanHide())
              .map((column) => (
                <DropdownMenuCheckboxItem
                  checked={column.getIsVisible()}
                  className="capitalize"
                  key={column.id}
                  onCheckedChange={(value) => column.toggleVisibility(!!value)}
                >
                  {column.id}
                </DropdownMenuCheckboxItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {users.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-md border border-dashed py-16 text-center">
          <h2 className="font-semibold text-xl">No members found</h2>
          <p className="text-muted-foreground">
            Invite teammates from your organisation dashboard or adjust filters.
          </p>
        </div>
      ) : (
        <div className="rounded-md border bg-card">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    data-state={row.getIsSelected() && "selected"}
                    key={row.id}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    className="h-24 text-center"
                    colSpan={columns.length}
                  >
                    No results.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="flex items-center justify-end space-x-2 py-4">
        <Button
          disabled={!table.getCanPreviousPage()}
          onClick={() => {
            const newParams = new URLSearchParams(searchParams);
            newParams.set("page", String(page - 1));
            setSearchParams(newParams);
          }}
          size="icon"
          title="Previous"
          type="button"
          variant="outline"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="text-muted-foreground text-sm">
          Page {page} of {totalPages || 1}
        </div>
        <Button
          disabled={!table.getCanNextPage()}
          onClick={() => {
            const newParams = new URLSearchParams(searchParams);
            newParams.set("page", String(page + 1));
            setSearchParams(newParams);
          }}
          size="icon"
          title="Next"
          type="button"
          variant="outline"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function UserActions({
  user,
}: {
  user: {
    id: string;
    active: boolean;
    subscription: { status: string; plan: { name: string } } | null;
  };
}) {
  const dcCancel = useDoubleCheck();

  return (
    <div className="flex gap-2">
      {user.subscription?.status === "active" && (
        <Form action="/resources/subscription/cancel" method="POST">
          <AuthenticityTokenInput />
          <input name="userId" type="hidden" value={user.id} />
          <Button
            size="icon"
            type="submit"
            variant={dcCancel.doubleCheck ? "destructive" : "outline"}
            {...dcCancel.getButtonProps({
              title: dcCancel.doubleCheck
                ? "Are you sure?"
                : "Cancel Subscription",
            })}
          >
            <XCircle className="h-4 w-4" />
          </Button>
        </Form>
      )}
      {user.active && (
        <Form method="POST">
          <AuthenticityTokenInput />
          <input name="intent" type="hidden" value="ban" />
          <input name="userId" type="hidden" value={user.id} />
          <Button
            size="icon"
            title="Ban User"
            type="submit"
            variant="secondary"
          >
            <Ban className="h-4 w-4" />
          </Button>
        </Form>
      )}
      {!user.active && (
        <Form method="POST">
          <AuthenticityTokenInput />
          <input name="intent" type="hidden" value="unban" />
          <input name="userId" type="hidden" value={user.id} />
          <Button size="icon" title="Unban User" type="submit">
            <CheckCircle className="h-4 w-4" />
          </Button>
        </Form>
      )}
    </div>
  );
}
