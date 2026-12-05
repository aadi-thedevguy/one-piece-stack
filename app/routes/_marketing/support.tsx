import { redirect } from "react-router";

/** Legacy stub route — keep /support working by sending visitors to /contact. */
export function loader() {
  return redirect("/contact");
}
