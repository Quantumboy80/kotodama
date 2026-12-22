import { getSession } from "@/lib/db/user";
import { redirect } from "next/navigation";
import ConnectorsManager from "@/components/connectors/ConnectorsManager";

export const metadata = {
  title: "Connectors & MCP | Kotodama",
  description:
    "Connect your personal workspaces, GitHub, Notion, Google Docs, and custom MCP servers to Kotodama AI.",
};

export default async function ConnectorsPage() {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/sign-in");
  }

  return (
    <div className="font-satoshi container mx-auto min-h-screen max-w-6xl px-4 py-8">
      <div className="mb-8">
        <h1 className="font-excon text-3xl font-black text-black sm:text-4xl dark:text-white">
          Workspace Connectors &amp; MCP
        </h1>
        <p className="mt-2 text-base text-muted-foreground sm:text-lg">
          Connect your external apps and Model Context Protocol (MCP) servers so Kotodama AI can pull your study materials, code, and docs directly into conversations.
        </p>
      </div>

      <ConnectorsManager userId={session.user.id} />
    </div>
  );
}
