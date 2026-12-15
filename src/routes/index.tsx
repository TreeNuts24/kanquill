import { createFileRoute } from "@tanstack/react-router";
import { KanquillApp } from "@/components/kanquill/app";

export const Route = createFileRoute("/")({
  head: () => ({
    links: [{ rel: "canonical", href: "https://kanquill.zighresume.com/" }],
  }),
  component: Home,
});

function Home() {
  return <KanquillApp />;
}
