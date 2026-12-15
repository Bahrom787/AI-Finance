"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/misc";

/** react-markdown + remark-gfm (~45 KB gz) load only when an AI answer is actually shown. */
export const Markdown = dynamic(() => import("./markdown-impl").then((m) => m.Markdown), {
  ssr: false,
  loading: () => <Skeleton className="h-24 w-full" />,
});
