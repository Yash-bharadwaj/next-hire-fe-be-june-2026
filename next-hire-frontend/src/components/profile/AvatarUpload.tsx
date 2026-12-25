import { useRef } from "react";
import { Plus } from "lucide-react";
import { UserAvatar } from "@/components/shared/UserAvatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useAction } from "@/hooks/useAction";
import { API_BASE_URL } from "@/lib/api";
import { authService } from "@/services/authService";

export const AvatarUpload = ({ name, editing }: { name: string; editing: boolean }) => {
  const { user, setUser } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction();

  const upload = (file: File) =>
    run(
      async () => {
        const { profile_image_url } = await authService.uploadAvatar(file);
        if (user) setUser({ ...user, profile_image_url });
      },
      { success: "Profile photo updated", failure: "Couldn't upload profile photo" },
    );

  return (
    <div className="flex items-center gap-6">
      <UserAvatar
        size="xl"
        src={user?.profile_image_url && `${API_BASE_URL}${user.profile_image_url}`}
        name={name || user?.email}
      />
      {editing && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            aria-label="Profile photo"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
          <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()} loading={busy}>
            <Plus />
            Upload Photo
          </Button>
        </>
      )}
    </div>
  );
};
