import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { getInvitationAdmin, isEmbeddedWorkspace } from "@/lib/invitation-admin-auth";
import { DashboardTopbar } from "@/components/dashboard/topbar";
import { adminNav } from "@/config/dashboard-nav";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await getInvitationAdmin();
  if (!admin) {
    if (isEmbeddedWorkspace()) redirect("/login?next=%2Fadmin%3Ftab%3Deinvite");
    const session = await auth();
    if (!session?.user) redirect("/sign-in?callbackUrl=/admin");
    redirect("/dashboard");
  }

  // Workspace administrators are intentionally not given a customer identity
  // or a NextAuth session. Sign out from the main workspace, which clears both
  // studio cookies. Build assembly rewrites standalone /admin links, so the
  // top-level workspace URL is assembled here as a distinct destination.
  const workspaceHome = ["/", "admin?tab=einvite"].join("");
  return (
    <div className="relative flex min-h-svh flex-col bg-[#f5f4f7] text-[#27232d]">
      {admin.source === "workspace" ? (
        <header className="space-y-3 border-b bg-white p-4">
          <div className="flex items-center justify-between gap-4">
            <div><strong>E-Invite</strong><span className="ml-3 text-sm">{admin.name}</span></div>
            <a href={workspaceHome} target="_top" className="text-sm underline">Back to workspace</a>
          </div>
          <nav aria-label="E-Invite admin" className="flex flex-wrap gap-4 text-sm">
            {adminNav.map(({ href, title }) => <a className="underline" key={href} href={href}>{title}</a>)}
          </nav>
        </header>
      ) : <DashboardTopbar user={admin} isAdmin />}
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto w-full max-w-[1600px]">{children}</div>
      </main>
    </div>
  );
}
