import Link from "next/link";
import { PageMessage } from "../components/ui/page-message";

export default function NotFound() {
  return <PageMessage title="Page not found" description="Check the address or return to NetLore."
    action={<Link className="button button--primary" href="/">Go home</Link>} />;
}
