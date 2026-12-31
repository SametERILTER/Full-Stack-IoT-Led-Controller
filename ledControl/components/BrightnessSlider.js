import React from 'react';
import TrackSlider from './TrackSlider';
import { useLed } from '../context/LedContext';

export default function BrightnessSlider({ onValueChange, initialValue = 255, fillColor }) {
    const { accentColor } = useLed();
    return (
        <TrackSlider
            label="PARLAKLIK"
            iconName="sun"
            initialValue={initialValue}
            fillColor={fillColor || accentColor}
            onValueChange={onValueChange}
        />
    );
}
