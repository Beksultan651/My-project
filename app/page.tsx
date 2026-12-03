import Home from "@/components/home-page";

// The authentication gate restores the session on the client.
export const instant = false;

export default function Page() {
  return <Home />;
}
