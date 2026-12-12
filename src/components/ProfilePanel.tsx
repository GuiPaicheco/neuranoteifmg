import { useState, type ChangeEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { request } from "@/lib/api";
import { errorText, useStore, type User } from "@/store/useStore";

export function ProfileAvatar({ name, avatar }: { name: string; avatar?: string | null }) {
  return (
    <span className="profile-monogram" aria-hidden="true">
      {avatar ? <img src={avatar} alt="" /> : name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}

async function prepareAvatar(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error("Escolha uma imagem PNG, JPEG ou WebP de até 10 MB.");
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const edge = Math.min(image.naturalWidth, image.naturalHeight);
    if (!edge) throw new Error("Imagem vazia.");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas indisponível.");
    context.drawImage(image, (image.naturalWidth - edge) / 2, (image.naturalHeight - edge) / 2, edge, edge, 0, 0, 256, 256);
    return canvas.toDataURL("image/png");
  } catch {
    throw new Error("Não foi possível abrir a imagem. Escolha outro arquivo.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ProfilePanel({ user }: { user: User }) {
  const { setUser, logout } = useStore();
  const [avatar, setAvatar] = useState<string | null | undefined>(undefined);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const preview = avatar === undefined ? user.avatar : avatar;

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setReading(true);
    setError("");
    try {
      setAvatar(await prepareAvatar(file));
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setReading(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reading || busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const saved = await request<User>("/users/me", "PATCH", { name: data.get("name"), bio: data.get("bio"), avatar });
      setUser(saved);
      setAvatar(undefined);
      toast.success("Perfil atualizado.", { position: "top-center" });
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Excluir sua conta, as notas e os anexos deste login? Esta ação é permanente.")) return;
    setBusy(true);
    setError("");
    try {
      await request("/users/me", "DELETE");
      await logout();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="work-panel settings-page">
      <div className="page-heading"><h1>Minha conta</h1><p>Gerencie os dados e a foto do seu perfil.</p></div>
      <form className="detail-section space-y-4" onSubmit={save}>
        <fieldset disabled={busy || reading} className="space-y-4">
          <div className="account-identity profile-photo-editor">
            <ProfileAvatar name={user.name} avatar={preview} />
            <div className="min-w-0 space-y-2">
              <Label htmlFor="profile-avatar">Foto de perfil</Label>
              <Input id="profile-avatar" type="file" accept="image/png,image/jpeg,image/webp" onChange={choosePhoto} />
              <p>PNG, JPEG ou WebP, até 10 MB. A foto será recortada em formato quadrado.</p>
              {preview && <Button variant="ghost" type="button" onClick={() => setAvatar(null)}>Remover foto</Button>}
            </div>
          </div>
          <div><Label htmlFor="profile-name">Nome</Label><Input id="profile-name" name="name" defaultValue={user.name} required maxLength={100} /></div>
          <div><Label htmlFor="profile-email">E-mail de login</Label><Input id="profile-email" type="email" value={user.email} readOnly /></div>
          <div><Label htmlFor="profile-bio">Biografia</Label><Textarea id="profile-bio" name="bio" defaultValue={user.bio} maxLength={500} /></div>
          <Button type="submit">{reading ? "Preparando foto…" : busy ? "Salvando…" : "Salvar perfil"}</Button>
        </fieldset>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      <section className="detail-section space-y-3">
        <h2>Excluir conta</h2>
        <p className="text-sm text-muted-foreground">O acervo vinculado a este login e seus anexos serão excluídos. Notas de outros espaços compartilhados permanecem nesses espaços.</p>
        <Button variant="destructive" onClick={() => void remove()} disabled={busy || reading}>Excluir minha conta</Button>
      </section>
    </section>
  );
}
