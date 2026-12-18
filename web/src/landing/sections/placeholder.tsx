/** Slot de imagem: placeholder cinza com legenda "imagem: ..." (nenhuma imagem de terceiros é copiada). */
export function ImagePlaceholder({ caption, className = "" }: { caption: string; className?: string }) {
  return (
    <div
      className={`flex items-center justify-center bg-[#d9d6df] p-4 text-center ${className}`}
      data-testid="image-placeholder"
      role="img"
      aria-label={caption}
    >
      <span className="max-w-[80%] text-[15px] leading-5 font-medium text-[#3b3547]">{caption}</span>
    </div>
  );
}
