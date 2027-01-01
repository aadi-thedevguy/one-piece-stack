import { DropdownMenuTrigger } from "@radix-ui/react-dropdown-menu";
import { LogOutIcon, User2Icon } from "lucide-react";
import { type FormEvent, useRef } from "react";
import { Form, Link, useSubmit } from "react-router";
import { AuthenticityTokenInput } from "remix-utils/csrf/react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
} from "~/components/ui/dropdown-menu";
import { adminPlaceholderAvatar } from "~/constants/keys";
import { useTranslation } from "~/lib/i18n";
import { cn, getUserImgSrc, useUser } from "~/lib/utils";
import { Button, buttonVariants } from "../ui/button";

export function UserDropdown() {
  const user = useUser();
  const { t } = useTranslation();
  const submit = useSubmit();
  const formRef = useRef<HTMLFormElement>(null);
  const isAdmin = user.roles.some((role) => role.name === "superadmin");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Link
          className={cn(
            buttonVariants({ variant: "secondary" }),
            "flex items-center gap-2"
          )}
          // this is for progressive enhancement
          onClick={(e: FormEvent) => e.preventDefault()}
          to="my-profile"
        >
          <img
            alt={user.name ?? user.username}
            className="h-8 w-8 rounded-full object-cover"
            height={32}
            src={
              isAdmin && !user.image
                ? adminPlaceholderAvatar
                : getUserImgSrc(user.image?.objectKey)
            }
            width={32}
          />
          <span className="hidden font-bold text-body-sm sm:inline">
            {user.name ?? user.username}
          </span>
        </Link>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent align="start" sideOffset={8}>
          <DropdownMenuItem asChild>
            <Link
              className="flex items-center gap-2"
              prefetch="intent"
              to="my-profile"
            >
              <User2Icon className="h-4 w-4" />
              <span>{t("common.profile")}</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link
              className="flex items-center gap-2"
              prefetch="intent"
              to="/dashboard"
            >
              <span>{t("nav.dashboard")}</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            asChild
            // this prevents the menu from closing before the form submission is completed
            onSelect={(event) => {
              event.preventDefault();
              submit(formRef.current);
            }}
          >
            <Form action="/logout" method="POST" ref={formRef}>
              <AuthenticityTokenInput />
              <Button
                className="flex items-center gap-2"
                type="submit"
                variant="link"
              >
                <LogOutIcon className="h-4 w-4" />
                <span>{t("common.logout")}</span>
              </Button>
            </Form>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenu>
  );
}
