"use client"

import { Camera, Loader2 } from "lucide-react"

import { PROFILE_PHOTO_ACCEPT, useProfilePhotoUpload } from "@/components/use-profile-photo-upload"
import type { CvProfileImage } from "@/lib/cv-content"

/** Portrait upload for the CV editor: one shared photo, shown per CV. */
export function CvPhotoField({
  image, defaultSrc, name, showPhoto, presetName, presetCount, onChange, onToggleShow,
}: {
  image?: CvProfileImage
  defaultSrc: string
  name: string
  showPhoto: boolean
  presetName: string
  presetCount: number
  onChange: (image: CvProfileImage | undefined) => void
  onToggleShow: (show: boolean) => void
}) {
  const upload = useProfilePhotoUpload((url) => onChange({ url, alt: `${name} portrait` }))
  return (
    <div className="cv-photo-field">
      <div className="cv-photo-field__preview" data-hidden={!showPhoto || undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image?.url || defaultSrc} alt={image?.alt || `${name} portrait`} />
      </div>
      <div className="cv-photo-field__body">
        <span className="cv-field__label">Profile photo</span>
        <div className="cv-photo-field__actions">
          <input ref={upload.inputRef} type="file" accept={PROFILE_PHOTO_ACCEPT} hidden onChange={upload.onFileChange} />
          <button type="button" className="cv-btn cv-btn--sm" onClick={upload.openPicker} disabled={upload.isUploading}>
            {upload.isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
            {upload.isUploading ? "Uploading…" : image ? "Change photo" : "Upload photo"}
          </button>
          {image && <button type="button" className="cv-btn cv-btn--sm" onClick={() => onChange(undefined)} disabled={upload.isUploading}>Use default</button>}
        </div>
        <label className="cv-option-row">
          <input type="checkbox" checked={showPhoto} onChange={(event) => onToggleShow(event.target.checked)} />
          <span><strong>Show photo in “{presetName}”</strong><small>{presetCount > 1 ? "Applies to this CV only; the photo itself is shared by all CVs." : "You can hide it at any time."}</small></span>
        </label>
        {upload.error && <span className="cv-field__hint cv-photo-field__error" role="alert">{upload.error}</span>}
      </div>
    </div>
  )
}
