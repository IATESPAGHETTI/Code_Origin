import { Loader2 } from "lucide-react";

export default function LoadingState({ label = "Loading…" }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-gray-400 gap-2">
      <Loader2 size={20} className="animate-spin" />
      <span className="text-xs">{label}</span>
    </div>
  );
}
