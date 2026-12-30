import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus } from "lucide-react";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import { ManagementDialog } from "@/components/management-dialog";
import { Button } from "@/components/ui/button";
import { DELIVERY_QUERY } from "@/features/delivery/delivery-api";
import {
  accountsKey,
  AUTH_API,
  type CurrentUser,
  roleLabel,
  sessionQuery,
  writeApi,
} from "./auth-api";
import { UserAvatar } from "./user-avatar";

const AVATAR_FILE_FIELD = "avatar";
const AVATAR_MAX_MB = 5;
const AVATAR_MAX_BYTES = AVATAR_MAX_MB * 1024 * 1024;
const AVATAR_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MY_AVATAR_API = `${AUTH_API.avatars}/me`;
type Selection = { file: File; url: string };
type AvatarChange = { avatarVersion: string | null };

function updateAvatar(file: File | null) {
  if (!file) return writeApi<AvatarChange>(MY_AVATAR_API, undefined, "DELETE");
  const form = new FormData();
  form.append(AVATAR_FILE_FIELD, file);
  return writeApi<AvatarChange>(MY_AVATAR_API, form, "PUT");
}

function AvatarEditor({ user }: { user: CurrentUser }) {
  const query = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [validation, setValidation] = useState("");
  const [notice, setNotice] = useState("");
  const upload = useMutation({
    mutationFn: updateAvatar,
    onSuccess: (change) => {
      query.setQueryData<CurrentUser | null>(sessionQuery.queryKey, (current) =>
        current?.id === user.id ? { ...current, ...change } : current,
      );
      void query.invalidateQueries({ queryKey: accountsKey });
      void query.invalidateQueries({ queryKey: DELIVERY_QUERY });
      setSelection(null);
      setNotice(change.avatarVersion ? "头像已更新。" : "已恢复默认头像。");
    },
  });

  useEffect(
    () => () => {
      if (selection) URL.revokeObjectURL(selection.url);
    },
    [selection],
  );

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    upload.reset();
    setSelection(null);
    setNotice("");
    setValidation("");
    if (!file.size || file.size > AVATAR_MAX_BYTES) {
      setValidation(`请选择不超过 ${AVATAR_MAX_MB} MB 的图片。`);
      return;
    }
    if (file.type && !AVATAR_IMAGE_TYPES.includes(file.type)) {
      setValidation("请选择 JPG、PNG 或 WebP 图片。");
      return;
    }
    setSelection({ file, url: URL.createObjectURL(file) });
  }

  function save(file: File | null) {
    setNotice("");
    setValidation("");
    upload.mutate(file);
  }

  const error = validation || upload.error?.message;
  return (
    <div className="space-y-4">
      <div className="flex min-w-0 items-center gap-4 rounded-xl border border-border bg-muted/40 p-4">
        <UserAvatar user={user} preview={selection?.url} className="size-18 text-xl" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{user.username}</p>
          <p className="truncate text-xs text-muted-foreground">
            {selection?.file.name ?? roleLabel[user.role]}
          </p>
        </div>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept={AVATAR_IMAGE_TYPES.join(",")}
        onChange={choose}
        hidden
      />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 rounded-full"
          aria-describedby="avatar-file-hint"
          disabled={upload.isPending}
          onClick={() => fileInput.current?.click()}
        >
          <ImagePlus aria-hidden="true" />
          选择图片
        </Button>
        {selection && (
          <Button
            type="button"
            className="min-h-11 rounded-full"
            disabled={upload.isPending}
            onClick={() => save(selection.file)}
          >
            {upload.isPending ? "正在保存…" : "保存头像"}
          </Button>
        )}
        {!selection && user.avatarVersion && (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 rounded-full"
            disabled={upload.isPending}
            onClick={() => save(null)}
          >
            {upload.isPending ? "正在恢复…" : "恢复默认头像"}
          </Button>
        )}
      </div>
      <p id="avatar-file-hint" className="text-xs text-muted-foreground">
        支持 JPG、PNG 或 WebP，不超过 {AVATAR_MAX_MB} MB。
      </p>
      {error && (
        <p role="alert" className="text-sm text-status-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-status-ready">
          {notice}
        </p>
      )}
    </div>
  );
}

export function AvatarDialog({ user }: { user: CurrentUser }) {
  return (
    <ManagementDialog
      title="个人头像"
      description="选择并预览一张图片，作为你在 ShipDeck 中的头像。"
      trigger={
        <Button
          type="button"
          variant="ghost"
          aria-label="个人头像"
          title="更换头像"
          className="h-11 min-w-0 gap-2.5 px-1 text-left md:flex-1 md:justify-start md:px-1.5"
        >
          <UserAvatar user={user} className="size-8 text-xs" />
          <span className="hidden min-w-0 md:grid">
            <span className="truncate text-sm font-medium">{user.username}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">
              {roleLabel[user.role]}
            </span>
          </span>
        </Button>
      }
    >
      {() => <AvatarEditor user={user} />}
    </ManagementDialog>
  );
}
