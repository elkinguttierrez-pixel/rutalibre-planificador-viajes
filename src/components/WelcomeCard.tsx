import React from 'react';
import { Check, Map as MapIcon, Sparkles } from 'lucide-react';

interface WelcomeCardProps {
  onLoadExample: () => void;
}

export const WelcomeCard: React.FC<WelcomeCardProps> = React.memo(({ onLoadExample }) => (
  <div className="welcome-card">
    <div className="welcome-icon">
      <MapIcon size={20} />
    </div>
    <h2>Empieza a planear tu viaje</h2>
    <p>
      Escribe tu <strong>origen</strong> y <strong>destino</strong>, agrega las paradas que quieras
      en el camino o haz clic directamente sobre el mapa.
    </p>
    <ul className="welcome-features">
      <li>
        <Check size={14} /> Rutas en carro con múltiples paradas y tiempos reales
      </li>
      <li>
        <Check size={14} /> División automática del recorrido en tramos de 2 a 3 horas
      </li>
      <li>
        <Check size={14} /> Arrastra los marcadores en el mapa para ajustar tu ruta
      </li>
      <li>
        <Check size={14} /> Envía el recorrido listo a Google Maps, Waze o GPX
      </li>
    </ul>
    <button type="button" className="btn-example" onClick={onLoadExample}>
      <Sparkles size={15} />
      <span>Probar ruta de ejemplo</span>
    </button>
  </div>
));

WelcomeCard.displayName = 'WelcomeCard';
