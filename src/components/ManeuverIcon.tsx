import React from 'react';
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  Navigation,
  RotateCcw,
} from 'lucide-react';

interface ManeuverIconProps {
  type: string;
  modifier?: string;
  size?: number;
}

export const ManeuverIcon: React.FC<ManeuverIconProps> = ({
  type,
  modifier,
  size = 15,
}) => {
  if (type === 'arrive') return <Flag size={size} />;
  if (type === 'depart') return <Navigation size={size} />;
  if (modifier === 'uturn') return <RotateCcw size={size} />;
  if (modifier?.includes('left')) return <CornerUpLeft size={size} />;
  if (modifier?.includes('right')) return <CornerUpRight size={size} />;
  return <ArrowUp size={size} />;
};
