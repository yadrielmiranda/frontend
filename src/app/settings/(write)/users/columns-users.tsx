// src/app/settings/(write)/users/columns-users.tsx
"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import {
  KeyRound,
  MoreHorizontal,
  Trash2,
  UserCog,
  Star,
  Power,
  PowerOff,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeleteConfirmationDialog } from "@/components/delete-conf-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { isAdminRole } from "@/lib/rbac";

import type { User } from "@/lib/types";
import { deleteUser, setUserActive } from "@/app/api/users.api";

const getUserStatus = (user: User): string => {
  if (user.deletedAt) {
    return "Deleted";
  }

  return !user.isActive || user.networkAccessBlocked ? "Inactive" : user.networkSalesBlocked ? "Business paused" : "Active";
};

const getDealerMode = (user: User): string => {
  if (user.role.name !== "dealer" || user.dealerLevel === "DISTRIBUTOR") return "—";
  if (user.parentDealerId && user.parentDealer?.dealerMode !== "INTERNAL") return "—";
  return user.dealerMode ?? "EXTERNAL";
};

export const columns: ColumnDef<User>[] = [
  {
    accessorKey: "username",
    header: "Username",
    filterFn: "includesString",
  },
  {
    accessorKey: "firstName",
    header: "First Name",
    filterFn: "includesString",
  },
  {
    accessorKey: "lastName",
    header: "Last Name",
    filterFn: "includesString",
  },
  {
    id: "email",
    accessorFn: (user) => user.role.name === "technician" ? user.contactEmail ?? "" : user.email,
    header: "Email",
    filterFn: "includesString",
    cell: ({ row, getValue }) => (
      <div>
        <span>{getValue<string>() || "—"}</span>
        {row.original.role.name === "technician" && row.original.contactEmail && (
          <p className="text-xs text-muted-foreground">Contact email</p>
        )}
      </div>
    ),
  },
  {
    id: "roleName",
    accessorFn: (user) => user.role.name,
    header: "Role",
    filterFn: "equalsString",
    cell: ({ row }) => {
      const roleName = row.original.role.name;

      return (
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
            roleName === "admin"
              ? "bg-blue-100 text-blue-800"
              : "bg-gray-100 text-gray-800"
          }`}
        >
          {roleName === "dealer" ? (row.original.dealerLevel ?? "Dealer").toLowerCase() : roleName}
        </span>
      );
    },
  },
  {
    accessorKey: "markupOverride",
    header: "Custom Markup",
    cell: ({ row }) => {
      const user = row.original;

      if (user.role.name === "technician") return <span className="text-gray-400">Not applicable</span>;

      if (user.markupOverride !== null && user.markupOverride !== undefined) {
        return (
          <div className="flex items-center gap-1 font-semibold text-blue-600">
            <Star className="h-4 w-4 fill-yellow-400 text-yellow-500" />
            <span>{(user.markupOverride * 100).toFixed(2)}%</span>
          </div>
        );
      }

      return <span className="italic text-gray-400">Default</span>;
    },
  },
  {
    id: "dealerMode",
    accessorFn: getDealerMode,
    header: "Dealer Mode",
    cell: ({ row }) => {
      const user = row.original;
      const mode = getDealerMode(user);
      if (mode === "—") return mode;

      return (
        <span className="text-xs font-semibold capitalize">
          {mode.toLowerCase()}
        </span>
      );
    },
  },
  {
    id: "status",
    accessorFn: (user) => getUserStatus(user),
    header: "Status",
    filterFn: "equalsString",
    cell: ({ row }) => {
      const user = row.original;

      if (user.deletedAt) {
        return (
          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
            Deleted
          </span>
        );
      }

      return (
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            user.isActive && !user.networkAccessBlocked && !user.networkSalesBlocked
              ? "bg-green-100 text-green-800"
              : "bg-yellow-100 text-yellow-800"
          }`}
        >
          {getUserStatus(user)}
        </span>
      );
    },
  },
  {
    id: "actions",
    cell: function UserActions({ row }) {
      const u = row.original;
      const isDeleted = !!u.deletedAt;
      const router = useRouter();
      const { user, isAuthenticated } = useAuth();
      const { locale } = usePortalLanguage();

      const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
      const [showActiveConfirm, setShowActiveConfirm] = useState(false);

      const nextIsActive = !u.isActive;
      const activeActionLabel = u.isActive
        ? "Deactivate User"
        : "Activate User";

      const handleToggleActive = async () => {
        try {
          await setUserActive(u.id, nextIsActive);
          toast.success(u.isActive ? "User deactivated." : "User activated.");
          router.refresh();
        } catch (err) {
          toast.error((err as { message?: string })?.message || "Update failed");
        } finally {
          setShowActiveConfirm(false);
        }
      };

      const handleDelete = async () => {
        try {
          await deleteUser(u.id);
          toast.success("User deleted successfully.");
          router.refresh();
        } catch (err) {
          toast.error((err as { message?: string })?.message || "Delete failed");
        } finally {
          setShowDeleteConfirm(false);
        }
      };

      return (
        <div className="text-right">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-8 w-8 p-0">
                <span className="sr-only">Open menu</span>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuSeparator />

              {isDeleted ? (
                <div className="px-2 py-3 text-sm text-muted-foreground">
                  This account has been deleted.
                </div>
              ) : (
                <>
                  <DropdownMenuItem asChild>
                    <Link href={`/settings/users/${u.id}/edit`}>
                      <UserCog className="mr-2 h-4 w-4" />
                      <span>Edit Role & Markup</span>
                    </Link>
                  </DropdownMenuItem>

                  {isAuthenticated && isAdminRole(user?.role?.name) && u.role.name !== "technician" && (
                    <DropdownMenuItem asChild>
                      <Link href={`/settings/user-balances/${u.id}`} prefetch={false} lang={locale}>
                        <Wallet className="mr-2 h-4 w-4" />
                        <span>{locale === "es" ? "Ver saldo" : "View balance"}</span>
                      </Link>
                    </DropdownMenuItem>
                  )}

                  <DropdownMenuItem
                    onSelect={() => {
                      setShowActiveConfirm(true);
                    }}
                  >
                    {u.isActive ? (
                      <PowerOff className="mr-2 h-4 w-4" />
                    ) : (
                      <Power className="mr-2 h-4 w-4" />
                    )}

                    <span>{activeActionLabel}</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem asChild>
                    <Link href={`/settings/users/${u.id}/change-password`}>
                      <KeyRound className="mr-2 h-4 w-4" />
                      <span>Change Password</span>
                    </Link>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator />

                  <DropdownMenuItem
                    className="group text-red-600 focus:bg-red-50 focus:text-red-700"
                    onSelect={(e) => {
                      e.preventDefault();
                      setShowDeleteConfirm(true);
                    }}
                  >
                    <Trash2 className="mr-2 h-4 w-4 text-red-600 group-focus:text-red-700" />
                    Delete User
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>

          <DeleteConfirmationDialog
            isOpen={showActiveConfirm}
            onClose={() => setShowActiveConfirm(false)}
            onConfirm={handleToggleActive}
            itemName={`user ${u.username}`}
            title={u.isActive ? "Deactivate user?" : "Activate user?"}
            description={
              u.isActive
                ? `This user will not be able to log in or use the system until activated again.`
                : `This user will be able to log in and use the system again.`
            }
            confirmText={u.isActive ? "Deactivate" : "Activate"}
          />

          <DeleteConfirmationDialog
            isOpen={showDeleteConfirm}
            onClose={() => setShowDeleteConfirm(false)}
            onConfirm={handleDelete}
            itemName={`user ${u.username}`}
          />
        </div>
      );
    },
  },
];
