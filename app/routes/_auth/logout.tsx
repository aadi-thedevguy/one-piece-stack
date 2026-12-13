import { redirect } from "react-router";
import { logout } from "~/lib/auth/auth.server";
import { validateCSRF } from "~/lib/csrf.server";
import type { Route } from "./+types/logout.ts";

export async function loader() {
  return redirect("/");
}

export async function action({ request }: Route.ActionArgs) {
  const formData = await request.formData();
  await validateCSRF(formData, request.headers);
  return logout({ request });
}
