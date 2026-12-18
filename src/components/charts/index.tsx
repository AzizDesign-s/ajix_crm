"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/feedback";

const loading = () => <Skeleton className="h-[240px] w-full" />;

/** Recharts is lazy-loaded so it never blocks the initial page render. */
export const BarChartView = dynamic(() => import("./charts").then((m) => m.BarChartView), { ssr: false, loading });
export const AreaChartView = dynamic(() => import("./charts").then((m) => m.AreaChartView), { ssr: false, loading });
export const DonutChartView = dynamic(() => import("./charts").then((m) => m.DonutChartView), { ssr: false, loading });
