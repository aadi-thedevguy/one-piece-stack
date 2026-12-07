import { parseWithZod } from "@conform-to/zod";
import { invariantResponse } from "@epic-web/invariant";
import { type ActionFunctionArgs, data, redirect } from "react-router";
import { setLocale } from "~/lib/locale.server";
import { LocaleFormSchema } from "~/lib/validations";

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const submission = parseWithZod(formData, {
    schema: LocaleFormSchema,
  });

  invariantResponse(submission.status === "success", "Invalid locale received");

  const { locale, redirectTo } = submission.value;

  const responseInit = {
    headers: { "set-cookie": setLocale(locale) },
  };
  if (redirectTo) {
    return redirect(redirectTo, responseInit);
  }
  return data({ result: submission.reply() }, responseInit);
}
