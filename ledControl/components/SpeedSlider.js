import React from 'react';
import TrackSlider from './TrackSlider';
import { useLed } from '../context/LedContext';

export default function SpeedSlider({ onValueChange, initialValue = 128, fillColor }) {
    const { accentColor } = useLed();
    return (
        <TrackSlider
            label="AKIŞ HIZI"
            iconName="zap"
            initialValue={initialValue}
            fillColor={fillColor || accentColor}
            onValueChange={onValueChange}
        />
    );
}
