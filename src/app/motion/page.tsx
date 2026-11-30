import type { Metadata } from "next";
import MotionDashboard from "@/components/motion/MotionDashboard";
import "./motion.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Motion · Zubair Atha", robots: { index: false, follow: false } };
export default function MotionPage() {
  return <MotionDashboard />;
}
