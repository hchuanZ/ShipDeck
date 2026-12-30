import { Clipboard } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function CopyValue({
  label,
  value,
  multiline = false,
}: {
  label: string;
  value: string;
  multiline?: boolean;
}) {
  const id = useId();
  const [notice, setNotice] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setNotice("已复制。");
    } catch {
      setNotice("无法自动复制，可选中字段手动复制。");
    }
  }

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <div className="flex min-w-0 items-start gap-2">
        {multiline ? (
          <Textarea
            id={id}
            readOnly
            value={value}
            rows={value.split("\n").length}
            className="min-w-0 font-mono text-xs leading-6"
            spellCheck={false}
            wrap="off"
          />
        ) : (
          <Input
            id={id}
            readOnly
            value={value}
            className="min-h-11 min-w-0 font-mono"
            spellCheck={false}
            autoComplete="off"
          />
        )}
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          aria-label={`复制${label}`}
          onClick={() => void copy()}
        >
          <Clipboard aria-hidden="true" />
          复制
        </Button>
      </div>
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
    </div>
  );
}
