import { Theme, DEFAULT_THEME } from '@/lib/themes';
import Dither from './Dither';
import LiquidEther from './LiquidEther';

interface InteractiveBackgroundProps {
    activeTab?: any;
    theme?: Theme;
}

export const InteractiveBackground: React.FC<InteractiveBackgroundProps> = ({ activeTab, theme = DEFAULT_THEME }) => {
    if (theme.type === 'static') {
        return (
            <div className={`absolute inset-0 z-0 ${theme.className || 'bg-black'} transition-colors duration-500`} />
        );
    }

    if (theme.variant === 'liquid') {
        return (
            <div className="absolute inset-0 z-0 bg-black">
                <LiquidEther
                    mouseForce={20}
                    cursorSize={100}
                    isViscous
                    viscous={30}
                    colors={["#5227FF", "#FF9FFC", "#B19EEF"]}
                    autoDemo
                    autoSpeed={0.5}
                    autoIntensity={2.2}
                    isBounce={false}
                    resolution={0.5}
                />
            </div>
        );
    }

    return (
        <div className="absolute inset-0 z-0 bg-black">
            <div className="opacity-80" style={{ width: '100%', height: '100%', position: 'relative' }}>
                <Dither
                    waveColor={theme.colors}
                    disableAnimation={false}
                    enableMouseInteraction
                    mouseRadius={0.3}
                    colorNum={theme.colorNum}
                    pixelSize={theme.pixelSize}
                    waveAmplitude={theme.waveAmplitude}
                    waveFrequency={theme.waveFrequency}
                    waveSpeed={theme.waveSpeed}
                />
            </div>
        </div>
    );
};
