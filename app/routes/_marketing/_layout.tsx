import { Outlet } from "react-router";

/**
 * Marketing surface shell — keeps home and legal/content pages off the
 * viewport edges on small screens.
 */
export default function MarketingLayout() {
  return (
    <div className="mx-auto w-full max-w-(--breakpoint-2xl) px-4 sm:px-6 lg:px-8">
      <Outlet />
    </div>
  );
}
