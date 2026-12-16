/** RF04: motivo compreensível para falha da câmera. */
export function cameraErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Permissão da câmera negada. Para usar a webcam, permita o acesso nas configurações do navegador.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "Nenhuma câmera encontrada neste dispositivo.";
  if (name === "NotReadableError") return "A câmera está em uso por outro aplicativo ou indisponível.";
  if (name === "NotSupportedError") return "Acesso à câmera bloqueado ou não suportado neste navegador.";
  if (!navigator.mediaDevices?.getUserMedia) return "Este navegador não oferece acesso à câmera (é necessário HTTPS ou localhost).";
  return `Não foi possível acessar a câmera (${name || "erro desconhecido"}).`;
}
