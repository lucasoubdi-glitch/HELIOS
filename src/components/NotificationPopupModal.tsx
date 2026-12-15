import { Bell, CheckCircle2, ExternalLink, Send } from 'lucide-react';
import { sanitizeExternalUrl } from '../constants';
import type { PlatformNotification } from '../types';

interface NotificationPopupModalProps {
  notification: PlatformNotification | null;
  onAcknowledge: () => void;
  previewMode?: boolean;
}

interface ParsedContentBlock {
  type: 'paragraph' | 'bullets';
  lines: string[];
}

function parseNotificationContent(rawContent: string): ParsedContentBlock[] {
  const rawLines = String(rawContent || '')
    .replace(/\r\n/g, '\n')
    .split('\n');

  const blocks: ParsedContentBlock[] = [];
  let currentParagraph: string[] = [];
  let currentBullets: string[] = [];

  const flushParagraph = () => {
    if (currentParagraph.length > 0) {
      blocks.push({ type: 'paragraph', lines: currentParagraph });
      currentParagraph = [];
    }
  };

  const flushBullets = () => {
    if (currentBullets.length > 0) {
      blocks.push({ type: 'bullets', lines: currentBullets });
      currentBullets = [];
    }
  };

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushBullets();
      continue;
    }

    if (/^[-•*]\s+/.test(trimmed)) {
      flushParagraph();
      currentBullets.push(trimmed.replace(/^[-•*]\s+/, '').trim());
    } else {
      flushBullets();
      currentParagraph.push(trimmed);
    }
  }

  flushParagraph();
  flushBullets();

  return blocks;
}

export function NotificationPopupModal({
  notification,
  onAcknowledge,
  previewMode = false,
}: NotificationPopupModalProps) {
  if (!notification) return null;

  const safeTelegramUrl = sanitizeExternalUrl(notification.telegramUrl);
  const blocks = parseNotificationContent(notification.content);
  const headerTitle = notification.headerTitle.trim() || 'Notification';
  const welcomeTitle = notification.welcomeTitle.trim();
  const telegramLabel =
    notification.telegramButtonText.trim() || 'Rejoindre le groupe Telegram';
  const okLabel = notification.okButtonText.trim() || 'OK';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="helios-notification-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-[440px] max-h-[88vh] flex flex-col rounded-3xl bg-[#14251C] text-white border border-[#263A30] shadow-2xl overflow-hidden">
        {/* En-tête vert émeraude avec cloche en haut à gauche */}
        <div className="bg-gradient-to-r from-[#079B70] to-[#10B981] px-5 py-4 flex items-center gap-3 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-[#080F0C]/25 border border-white/25 flex items-center justify-center text-white shrink-0">
            <Bell className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="helios-notification-title"
              className="text-base sm:text-lg font-semibold font-display text-white truncate"
            >
              {headerTitle}
            </h2>
            {previewMode && (
              <p className="text-[11px] font-medium text-white/90">
                Aperçu administrateur
              </p>
            )}
          </div>
        </div>

        {/* Corps sombre lisible */}
        <div className="bg-[#14251C] px-5 py-5 space-y-4 overflow-y-auto">
          {welcomeTitle && (
            <h3 className="text-base sm:text-lg font-semibold font-display text-white leading-snug">
              {welcomeTitle}
            </h3>
          )}

          <div className="space-y-3 text-[13px] sm:text-sm text-[#B5C5BC] leading-relaxed">
            {blocks.map((block, idx) =>
              block.type === 'bullets' ? (
                <ul
                  key={`bullets-${idx}`}
                  className="rounded-2xl bg-[#101C16] border border-[#263A30] p-3.5 sm:p-4 space-y-2.5"
                >
                  {block.lines.map((item, itemIdx) => (
                    <li
                      key={`item-${idx}-${itemIdx}`}
                      className="flex items-start gap-2.5 text-xs sm:text-[13px] text-white leading-relaxed"
                    >
                      <CheckCircle2
                        className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div key={`para-${idx}`} className="space-y-1.5">
                  {block.lines.map((line, lineIdx) => (
                    <p key={`line-${idx}-${lineIdx}`}>{line}</p>
                  ))}
                </div>
              )
            )}
          </div>
        </div>

        {/* Actions : Bouton Telegram vert citron + Bouton OK vert émeraude */}
        <div className="px-5 pb-5 pt-3.5 bg-[#14251C] border-t border-[#263A30] space-y-2.5 shrink-0">
          {safeTelegramUrl && (
            <a
              href={safeTelegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#84CC16] hover:bg-[#A3E635] active:scale-[0.99] text-[#080F0C] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all shadow-sm"
            >
              <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{telegramLabel}</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" aria-hidden="true" />
            </a>
          )}

          <button
            type="button"
            onClick={onAcknowledge}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#079B70] to-[#10B981] hover:brightness-110 active:scale-[0.99] text-white text-sm font-semibold transition-all cursor-pointer"
          >
            {okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
