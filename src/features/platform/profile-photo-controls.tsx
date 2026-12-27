"use client";

import { Camera } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { saveOwnPlatformProfile } from "./profile-photo-actions";
import { saveOwnWorkspacePhoto } from "@/features/profile/workspace-photo-action";
import { WORKSPACE_PROFILE_PHOTO_API } from "@/features/profile/workspace-photo-model";
import { inputPhotoError, PROFILE_PHOTO_ACCEPT, PROFILE_PHOTO_API } from "./profile-photo-model";
import { settingsPersonalCopy } from "./settings-personal-copy";
import { validDisplayName } from "./settings-personal-model";

function photoCopy(locale: string) {
  return locale === "ar"
    ? {
        title: "الصورة الشخصية",
        hint: "تظهر الصورة لك فقط. PNG أو JPEG أو WebP حتى 5 ميجابايت.",
        sharedHint: "يمكن لزملائك في مساحة العمل رؤية صورتك. PNG أو JPEG أو WebP حتى 5 ميجابايت.",
        file: "اختر صورة",
        remove: "إزالة الصورة",
        cancel: "التراجع عن تغيير الصورة",
        save: "حفظ التغييرات",
        review: "معاينة الصورة",
        ready: "الصورة جاهزة. اضغط على «حفظ التغييرات» لتطبيقها.",
        removeReady: "ستتم إزالة الصورة عند حفظ التغييرات.",
        type: "صيغة الملف غير مدعومة. اختر PNG أو JPEG أو WebP.",
        size: "حجم الصورة أكبر من 5 ميجابايت. اختر صورة أصغر.",
        pixels: "اختر صورة ثابتة لا تتجاوز 4096 بكسل لكل ضلع.",
        invalid: "تعذّرت قراءة الصورة. اختر ملف صورة آخر.",
        failed: "تعذّر حفظ الصورة. بقيت تغييرات الاسم دون حفظ.",
        nameFailed: "تعذّر حفظ اسم العرض. حاول مجددًا.",
        partial: "تم حفظ تغيير الصورة، لكن تعذّر حفظ اسم العرض. حاول مجددًا.",
        saved: "تم حفظ التغييرات.",
      }
    : {
        title: "Profile photo",
        hint: "Only you see your photo. PNG, JPEG or WebP, up to 5 MB.",
        sharedHint: "Colleagues in your workspace can see your photo. PNG, JPEG or WebP, up to 5 MB.",
        file: "Choose photo",
        remove: "Remove photo",
        cancel: "Undo photo change",
        save: "Save changes",
        review: "New photo preview",
        ready: "Preview ready. Save changes to use this photo.",
        removeReady: "The photo will be removed when you save.",
        type: "Unsupported file type. Choose PNG, JPEG or WebP.",
        size: "This photo is larger than 5 MB. Choose a smaller image.",
        pixels: "Choose a still image no larger than 4096 pixels per side.",
        invalid: "This image couldn't be read. Try another one.",
        failed: "Couldn't save the photo. Your name changes were not saved.",
        nameFailed: "Couldn't save your display name. Try again.",
        partial: "Your photo change was saved, but your display name wasn't. Try saving the name again.",
        saved: "Changes saved.",
      };
}

export function PlatformProfileControls({
  locale,
  name,
  email,
  avatarUrl,
  workspacePhotoOnly = false,
}: {
  locale: string;
  name: string;
  email: string;
  avatarUrl?: string;
  workspacePhotoOnly?: boolean;
}) {
  const c = photoCopy(locale);
  const profile = settingsPersonalCopy(locale);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const previewUrl = useRef<string | undefined>(undefined);
  const [pending, begin] = useTransition();
  const [savedName, setSavedName] = useState(name);
  const [value, setValue] = useState(name);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [remove, setRemove] = useState(false);
  const [avatarOverride, setAvatarOverride] = useState<string | null>();
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [nameError, setNameError] = useState<string>();
  const [photoError, setPhotoError] = useState<string>();

  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );

  function clearPhoto() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = undefined;
    setPreview(undefined);
    setFile(undefined);
    setRemove(false);
    if (input.current) input.current.value = "";
  }

  function applyPhoto(change: "uploaded" | "removed" | "unchanged") {
    if (change === "unchanged") return;
    setAvatarOverride(
      change === "removed"
        ? null
        : (workspacePhotoOnly ? WORKSPACE_PROFILE_PHOTO_API : PROFILE_PHOTO_API) + "?v=" + Date.now(),
    );
    setFailedAvatar(undefined);
    clearPhoto();
  }

  function photoValidation(code: string) {
    if (code === "profile_photo_size") return c.size;
    if (code === "profile_photo_type") return c.type;
    if (code === "profile_photo_pixels") return c.pixels;
    return c.invalid;
  }

  const existing = avatarOverride === undefined ? avatarUrl : avatarOverride;
  const imageSrc = remove ? undefined : (preview ?? existing);
  const nameChanged = !workspacePhotoOnly && value.trim() !== savedName;
  const photoChanged = Boolean(file || remove);

  return (
    <Card>
      <CardHeader
        title={workspacePhotoOnly ? c.title : profile.profile}
        description={workspacePhotoOnly ? c.sharedHint : profile.profileHint}
      />
      <CardBody>
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (pending || !(photoChanged || nameChanged)) return;
            setError(undefined);
            setNameError(undefined);
            setMessage(undefined);
            const clean = nameChanged ? validDisplayName(value) : undefined;
            if (clean === null) {
              setNameError(profile.nameError);
              return;
            }
            const form = new FormData();
            form.set("mode", remove ? "remove" : file ? "upload" : "keep");
            if (file) form.set("photo", file);
            if (clean !== undefined) form.set("name", clean);
            begin(async () => {
              try {
                const result = await (workspacePhotoOnly ? saveOwnWorkspacePhoto(form) : saveOwnPlatformProfile(form));
                if (!result.ok) {
                  if (result.photoSaved && result.photoSaved !== "unchanged") {
                    applyPhoto(result.photoSaved);
                    setError(c.partial);
                    router.refresh();
                  } else if (result.code === "profile_name_invalid") setNameError(profile.nameError);
                  else if (result.code === "profile_name_failed") setError(c.nameFailed);
                  else if (result.code === "profile_photo_failed") setError(c.failed);
                  else setPhotoError(photoValidation(result.code ?? ""));
                  return;
                }
                if (result.data.name !== undefined) {
                  setSavedName(result.data.name);
                  setValue(result.data.name);
                }
                applyPhoto(result.data.photo);
                setMessage(c.saved);
                router.refresh();
              } catch {
                setError(file || remove ? c.failed : c.nameFailed);
              }
            });
          }}
        >
          <fieldset disabled={pending} className="min-w-0 space-y-5">
            <div className="flex min-w-0 flex-wrap items-start gap-4 rounded-xl border border-border bg-surface-muted/40 p-4">
              <div className="relative shrink-0">
                {imageSrc && imageSrc !== failedAvatar ? (
                  <Image
                    src={imageSrc}
                    alt={preview ? c.review : ""}
                    width={64}
                    height={64}
                    unoptimized
                    onError={() => setFailedAvatar(imageSrc)}
                    className="size-16 rounded-full object-cover ring-2 ring-border"
                  />
                ) : (
                  <Avatar name={savedName || email} size="lg" className="size-16 text-xl" />
                )}
                <span className="absolute end-0 bottom-0 rounded-full border border-border bg-surface p-1 text-muted">
                  <Camera aria-hidden className="size-3.5" />
                </span>
              </div>
              <div className="min-w-0 flex-1 basis-48">
                <p className="mb-1 text-sm font-medium">{c.title}</p>
                <FormField label={c.file} hint={workspacePhotoOnly ? c.sharedHint : c.hint} error={photoError}>
                  <input
                    ref={input}
                    type="file"
                    accept={PROFILE_PHOTO_ACCEPT}
                    onChange={(event) => {
                      const selected = event.target.files?.[0];
                      clearPhoto();
                      setError(undefined);
                      setMessage(undefined);
                      if (!selected) return;
                      const problem = inputPhotoError(selected);
                      setPhotoError(problem ? photoValidation(problem) : undefined);
                      if (!problem) {
                        setFile(selected);
                        const url = URL.createObjectURL(selected);
                        previewUrl.current = url;
                        setPreview(url);
                      }
                    }}
                    className="w-full min-w-0 text-sm file:me-3 file:rounded-md file:border file:border-border file:bg-surface file:px-2 file:py-1.5 file:text-foreground"
                  />
                </FormField>
                {file || remove ? (
                  <>
                    <p role="status" className="mt-2 text-xs text-muted">
                      {file ? file.name + " · " + c.ready : c.removeReady}
                    </p>
                    <Button
                      size="sm"
                      type="button"
                      variant="outline"
                      className="mt-2"
                      onClick={() => {
                        clearPhoto();
                        setPhotoError(undefined);
                      }}
                    >
                      {c.cancel}
                    </Button>
                  </>
                ) : existing ? (
                  <Button
                    size="sm"
                    type="button"
                    variant="outline"
                    className="mt-2"
                    onClick={() => {
                      setMessage(undefined);
                      setRemove(true);
                    }}
                  >
                    {c.remove}
                  </Button>
                ) : null}
              </div>
            </div>
            {!workspacePhotoOnly ? (
              <>
                <FormField label={profile.name} error={nameError} hint={profile.nameHint}>
                  <Input
                    value={value}
                    autoComplete="name"
                    dir="auto"
                    maxLength={200}
                    onChange={(event) => {
                      setValue(event.target.value);
                      setNameError(undefined);
                      setMessage(undefined);
                    }}
                  />
                </FormField>
                <FormField label={profile.email} hint={profile.emailHint}>
                  <Input type="email" value={email} readOnly dir="ltr" />
                </FormField>
              </>
            ) : null}
            <Button type="submit" loading={pending} disabled={pending || !(photoChanged || nameChanged)}>
              {c.save}
            </Button>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            {message ? (
              <p role="status" className="text-sm text-success">
                {message}
              </p>
            ) : null}
          </fieldset>
        </form>
      </CardBody>
    </Card>
  );
}
