import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { STORAGE_KEYS } from '../config/constants';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[RutaLibre] Error inesperado en la interfaz:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetDraft = () => {
    try {
      localStorage.removeItem(STORAGE_KEYS.draft);
    } catch {
      // Ignore storage errors
    }
    window.location.href = window.location.pathname;
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-screen" role="alert">
          <div className="error-boundary-card">
            <div className="error-boundary-icon">
              <AlertTriangle size={24} />
            </div>
            <h1>Algo salió mal en RutaLibre</h1>
            <p>
              Ocurrió un error inesperado al mostrar el planificador. Tus viajes guardados están
              seguros en este navegador.
            </p>
            <div className="error-boundary-actions">
              <button type="button" className="btn-primary" onClick={this.handleReload}>
                <RotateCcw size={15} />
                <span>Recargar aplicación</span>
              </button>
              <button type="button" className="btn-secondary" onClick={this.handleResetDraft}>
                Reiniciar borrador
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
