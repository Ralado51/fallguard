"""v1.2 (rc16): avisos ao cuidador fora da tela (SIMULATED, EMAIL_SMTP, WHATSAPP_META).

O status do aviso é separado do ciclo do incidente: "enviado" nunca vira "recebido" nem
"reconhecido". Nenhum envio real acontece em testes; segredos ficam só no ambiente do
servidor e nunca aparecem em logs, respostas da API ou repr.
"""

from .adapters import (
    Adapter,
    DeliveryMessage,
    EmailSmtpAdapter,
    SendResult,
    SimulatedAdapter,
    WhatsAppD360SandboxAdapter,
    WhatsAppMetaAdapter,
    mask_email,
    mask_phone,
)
from .service import NotifyConfig, NotifyService, build_adapters, build_notifier, load_config

__all__ = [
    "Adapter",
    "DeliveryMessage",
    "EmailSmtpAdapter",
    "NotifyConfig",
    "NotifyService",
    "SendResult",
    "SimulatedAdapter",
    "WhatsAppD360SandboxAdapter",
    "WhatsAppMetaAdapter",
    "build_adapters",
    "build_notifier",
    "load_config",
    "mask_email",
    "mask_phone",
]
