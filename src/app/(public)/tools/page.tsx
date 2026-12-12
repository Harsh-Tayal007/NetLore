import { directoryMetadata } from "../../../modules/directory/pages";
import { networkToolsAvailable } from "./network-runtime";
import { ToolsHub } from "./tools-hub";

export const metadata = directoryMetadata("/tools", "Web tools",
  "Browser tools for URLs, bookmarks, public research, timestamps, and text.");

export default async function ToolsPage() {
  return <ToolsHub enabled={await networkToolsAvailable()} />;
}
