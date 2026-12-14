import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  ExternalLink,
  Link2,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { REQUEST_TIMEOUTS } from '../config/constants';
import { reverseGeocode } from '../services/geocoding';
import { LatLng, SharedDestination } from '../types';
import {
  buildWhatsAppLocationShareUrl,
  encodeDestinationToUrl,
  parseSharedDestinationInput,
} from '../utils/export';

interface ShareLocationCardProps {
  incomingDestination: SharedDestination | null;
  locatingOrigin: boolean;
  openSignal: number;
  onTraceFromMyLocation: () => void;
  onDismissIncoming: () => void;
  onApplySharedDestination: (dest: SharedDestination) => void;
  onUserLocationDetected: (coords: LatLng) => void;
  showToast: (message: string) => void;
}

interface CapturedLocation {
  lat: number;
  lng: number;
  placeName: string;
  accuracyMeters: number | null;
}

type ShareMode = 'send' | 'receive';

export const ShareLocationCard: React.FC<ShareLocationCardProps> = React.memo(
  ({
    incomingDestination,
    locatingOrigin,
    openSignal,
    onTraceFromMyLocation,
    onDismissIncoming,
    onApplySharedDestination,
    onUserLocationDetected,
    showToast,
  }) => {
    const [open, setOpen] = useState(false);
    const [mode, setMode] = useState<ShareMode>('send');
    const [senderName, setSenderName] = useState('');
    const [capturing, setCapturing] = useState(false);
    const [gpsError, setGpsError] = useState<string | null>(null);
    const [captured, setCaptured] = useState<CapturedLocation | null>(null);
    const [copied, setCopied] = useState(false);

    const [receiveInput, setReceiveInput] = useState('');
    const [receiveError, setReceiveError] = useState<string | null>(null);

    const cardRef = useRef<HTMLDivElement | null>(null);
    const copiedTimerRef = useRef<number | null>(null);

    const canNativeShare =
      typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    const captureCurrentLocation = useCallback(() => {
      if (!navigator.geolocation) {
        setGpsError('Tu navegador no soporta geolocalización GPS.');
        return;
      }

      setCapturing(true);
      setGpsError(null);

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accuracyMeters = Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : null;
          const fallbackName = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

          setCaptured({
            lat,
            lng,
            placeName: fallbackName,
            accuracyMeters,
          });
          setCapturing(false);
          onUserLocationDetected({ lat, lng });

          void reverseGeocode(lat, lng)
            .then((place) => {
              setCaptured((curr) =>
                curr && curr.lat === lat && curr.lng === lng
                  ? { ...curr, placeName: place.shortName || place.label }
                  : curr
              );
            })
            .catch(() => {
              // Keep coordinate fallback
            });
        },
        (err) => {
          setCapturing(false);
          if (err.code === err.PERMISSION_DENIED) {
            setGpsError('Permiso de ubicación denegado. Activa el GPS en tu navegador.');
          } else {
            setGpsError('No se pudo obtener tu ubicación actual. Intenta de nuevo.');
          }
        },
        { enableHighAccuracy: true, timeout: REQUEST_TIMEOUTS.geolocationMs }
      );
    }, [onUserLocationDetected]);

    // Open and capture when triggered from map control button
    useEffect(() => {
      if (openSignal === 0) return;
      setOpen(true);
      setMode('send');
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      captureCurrentLocation();
    }, [openSignal, captureCurrentLocation]);

    useEffect(() => {
      return () => {
        if (copiedTimerRef.current !== null) {
          window.clearTimeout(copiedTimerRef.current);
        }
      };
    }, []);

    const sharedDestPayload = useMemo<SharedDestination | null>(() => {
      if (!captured) return null;
      const cleanSender = senderName.trim() || undefined;
      return {
        lat: captured.lat,
        lng: captured.lng,
        name: captured.placeName,
        senderName: cleanSender,
      };
    }, [captured, senderName]);

    const shareUrl = useMemo(() => {
      if (!sharedDestPayload) return '';
      return encodeDestinationToUrl(sharedDestPayload);
    }, [sharedDestPayload]);

    const whatsappUrl = useMemo(() => {
      if (!sharedDestPayload || !shareUrl) return '';
      return buildWhatsAppLocationShareUrl(shareUrl, sharedDestPayload);
    }, [sharedDestPayload, shareUrl]);

    const handleCopyLink = useCallback(async () => {
      if (!shareUrl) return;
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        showToast('Enlace de tu ubicación copiado');
        if (copiedTimerRef.current !== null) {
          window.clearTimeout(copiedTimerRef.current);
        }
        copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2200);
      } catch {
        showToast('No se pudo copiar automáticamente; selecciona el enlace');
      }
    }, [shareUrl, showToast]);

    const handleNativeShare = useCallback(async () => {
      if (!sharedDestPayload || !shareUrl || !navigator.share) return;
      try {
        await navigator.share({
          title: sharedDestPayload.senderName
            ? `Ubicación de ${sharedDestPayload.senderName} · RutaLibre`
            : 'Mi ubicación como destino · RutaLibre',
          text: sharedDestPayload.senderName
            ? `Te comparto mi ubicación (${sharedDestPayload.senderName}) para trazar tu ruta en RutaLibre:`
            : 'Te comparto mi ubicación para trazar tu ruta en RutaLibre:',
          url: shareUrl,
        });
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          void handleCopyLink();
        }
      }
    }, [sharedDestPayload, shareUrl, handleCopyLink]);

    const handleReceiveSubmit = useCallback(
      (e: React.FormEvent) => {
        e.preventDefault();
        setReceiveError(null);
        const parsed = parseSharedDestinationInput(receiveInput);
        if (!parsed) {
          setReceiveError(
            'No reconocimos ese formato. Pega un enlace de RutaLibre, Google Maps o coordenadas (ej. 4.6533, -74.0836).'
          );
          return;
        }

        onApplySharedDestination(parsed);
        setReceiveInput('');
        setOpen(false);
      },
      [receiveInput, onApplySharedDestination]
    );

    return (
      <div className="share-loc-stack" ref={cardRef}>
        {incomingDestination && (
          <section
            className="incoming-dest-card"
            role="region"
            aria-label="Ubicación compartida recibida como destino"
          >
            <div className="incoming-dest-head">
              <div className="incoming-dest-badge">
                <MapPin size={14} />
                <span>
                  {incomingDestination.senderName
                    ? `Ubicación compartida por ${incomingDestination.senderName}`
                    : 'Ubicación compartida como destino'}
                </span>
              </div>
              <button
                type="button"
                className="incoming-dest-close"
                onClick={onDismissIncoming}
                aria-label="Cerrar aviso de destino compartido"
                title="Cerrar"
              >
                <X size={14} />
              </button>
            </div>

            <div className="incoming-dest-place">
              <strong>{incomingDestination.name}</strong>
              <span>
                {incomingDestination.lat.toFixed(5)}, {incomingDestination.lng.toFixed(5)}
              </span>
            </div>

            <button
              type="button"
              className="incoming-dest-cta"
              onClick={onTraceFromMyLocation}
              disabled={locatingOrigin}
            >
              {locatingOrigin ? (
                <Loader2 size={15} className="spin" />
              ) : (
                <Navigation size={15} />
              )}
              <span>
                {locatingOrigin
                  ? 'Obteniendo tu ubicación GPS...'
                  : 'Trazar ruta desde mi ubicación GPS'}
              </span>
            </button>

            <p className="incoming-dest-hint">
              Ya se cargó como <strong>Destino (B)</strong>. También puedes escribir tu origen en el
              campo A.
            </p>
          </section>
        )}

        <section className="share-loc-card" aria-label="Compartir ubicación como destino">
          <button
            type="button"
            className="share-loc-header"
            onClick={() => setOpen((prev) => !prev)}
            aria-expanded={open}
          >
            <div className="share-loc-header-left">
              <span className="share-loc-icon">
                <Share2 size={15} />
              </span>
              <div className="share-loc-titles">
                <strong>Compartir ubicación como destino</strong>
                <span>Envía tu GPS o recibe un enlace para trazar la ruta</span>
              </div>
            </div>
            <span className="share-loc-chevron">
              {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </span>
          </button>

          {open && (
            <div className="share-loc-body">
              <div className="share-loc-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'send'}
                  className={`share-loc-tab ${mode === 'send' ? 'active' : ''}`}
                  onClick={() => setMode('send')}
                >
                  <Send size={13} />
                  <span>Enviar mi GPS</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'receive'}
                  className={`share-loc-tab ${mode === 'receive' ? 'active' : ''}`}
                  onClick={() => setMode('receive')}
                >
                  <Link2 size={13} />
                  <span>Recibir enlace</span>
                </button>
              </div>

              {mode === 'send' ? (
                <div className="share-loc-send">
                  <label className="share-loc-field">
                    <span>Tu nombre o referencia (opcional)</span>
                    <input
                      type="text"
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="Ej. Carlos, Casa, Punto de encuentro..."
                      maxLength={60}
                    />
                  </label>

                  {!captured ? (
                    <button
                      type="button"
                      className="share-loc-primary-btn"
                      onClick={captureCurrentLocation}
                      disabled={capturing}
                    >
                      {capturing ? (
                        <Loader2 size={15} className="spin" />
                      ) : (
                        <Crosshair size={15} />
                      )}
                      <span>
                        {capturing
                          ? 'Obteniendo ubicación GPS...'
                          : 'Obtener mi ubicación y generar enlace'}
                      </span>
                    </button>
                  ) : (
                    <div className="share-loc-result">
                      <div className="share-loc-detected">
                        <div className="share-loc-detected-info">
                          <strong>{captured.placeName}</strong>
                          <span>
                            {captured.lat.toFixed(5)}, {captured.lng.toFixed(5)}
                            {captured.accuracyMeters !== null
                              ? ` · ±${captured.accuracyMeters} m`
                              : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="share-loc-refresh"
                          onClick={captureCurrentLocation}
                          disabled={capturing}
                          title="Actualizar ubicación GPS"
                          aria-label="Actualizar ubicación GPS"
                        >
                          <RefreshCw size={13} className={capturing ? 'spin' : ''} />
                        </button>
                      </div>

                      <input
                        type="text"
                        className="share-loc-url-input"
                        value={shareUrl}
                        readOnly
                        aria-label="Enlace para compartir ubicación como destino"
                        onFocus={(e) => e.currentTarget.select()}
                      />

                      <div className="share-loc-actions">
                        <button
                          type="button"
                          className={`share-loc-action-btn primary ${copied ? 'copied' : ''}`}
                          onClick={handleCopyLink}
                        >
                          {copied ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
                        </button>

                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="share-loc-action-btn whatsapp"
                        >
                          <ExternalLink size={14} />
                          <span>WhatsApp</span>
                        </a>

                        {canNativeShare && (
                          <button
                            type="button"
                            className="share-loc-action-btn"
                            onClick={handleNativeShare}
                          >
                            <Share2 size={14} />
                            <span>Compartir</span>
                          </button>
                        )}
                      </div>

                      {sharedDestPayload && (
                        <button
                          type="button"
                          className="share-loc-use-here"
                          onClick={() => {
                            onApplySharedDestination(sharedDestPayload);
                            setOpen(false);
                          }}
                        >
                          <MapPin size={13} />
                          <span>Usar esta ubicación como Destino (B) aquí</span>
                        </button>
                      )}
                    </div>
                  )}

                  {gpsError && (
                    <div className="share-loc-error" role="alert">
                      <AlertCircle size={14} />
                      <span>{gpsError}</span>
                    </div>
                  )}
                </div>
              ) : (
                <form className="share-loc-receive" onSubmit={handleReceiveSubmit}>
                  <label className="share-loc-field">
                    <span>Pega el enlace compartido o coordenadas</span>
                    <input
                      type="text"
                      value={receiveInput}
                      onChange={(e) => {
                        setReceiveInput(e.target.value);
                        if (receiveError) setReceiveError(null);
                      }}
                      placeholder="Enlace de RutaLibre, Google Maps o 4.6533, -74.0836"
                    />
                  </label>

                  <button
                    type="submit"
                    className="share-loc-primary-btn"
                    disabled={!receiveInput.trim()}
                  >
                    <Navigation size={15} />
                    <span>Cargar como Destino (B)</span>
                  </button>

                  {receiveError && (
                    <div className="share-loc-error" role="alert">
                      <AlertCircle size={14} />
                      <span>{receiveError}</span>
                    </div>
                  )}
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }
);

ShareLocationCard.displayName = 'ShareLocationCard';
