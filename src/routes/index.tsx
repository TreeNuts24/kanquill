import { createFileRoute } from "@tanstack/react-router";
import { KanquillApp } from "@/components/kanquill/app";

export const Route = createFileRoute("/")({
  component: Home,
});

function Home() {
  return <KanquillApp />;
}
