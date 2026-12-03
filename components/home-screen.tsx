"use client";

import { AdviceChat } from "@/components/advice-chat";
import { useServerPlan } from "@/components/use-server-plan";

export function HomeScreen() {
  useServerPlan();
  return <AdviceChat />;
}
