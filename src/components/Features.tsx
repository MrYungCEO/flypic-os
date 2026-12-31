import { Card } from './Card';
import { Palette, Share2, Zap, Shield } from 'lucide-react';

const FEATURES = [
    {
        icon: Palette,
        title: 'AI-Powered Creation',
        description: 'Generate stunning visuals with our advanced AI models tailored for artists.'
    },
    {
        icon: Zap,
        title: 'Lightning Fast',
        description: 'Real-time rendering and generation means no more waiting for your art.'
    },
    {
        icon: Share2,
        title: 'Community First',
        description: 'Share your creations instantly with a global community of digital artists.'
    },
    {
        icon: Shield,
        title: 'Secure Ownership',
        description: 'Your art is yours. We provide blockchain-backed proof of ownership.'
    }
];

export function Features() {
    return (
        <section className="py-24 relative overflow-hidden">
            <div className="container mx-auto px-4">
                <div className="text-center mb-16">
                    <h2 className="text-3xl md:text-5xl font-bold mb-4">Why Choose FlyPic?</h2>
                    <p className="text-gray-400 max-w-2xl mx-auto">
                        We provide the tools you need to take your digital art to the next level.
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                    {FEATURES.map((feature, index) => (
                        <Card key={index} className="group hover:border-blue-500/50 transition-colors">
                            <div className="w-12 h-12 rounded-lg bg-blue-500/10 flex items-center justify-center mb-4 group-hover:bg-blue-500/20 transition-colors">
                                <feature.icon className="w-6 h-6 text-blue-400" />
                            </div>
                            <h3 className="text-xl font-bold mb-2">{feature.title}</h3>
                            <p className="text-gray-400 text-sm leading-relaxed">
                                {feature.description}
                            </p>
                        </Card>
                    ))}
                </div>
            </div>
        </section>
    );
}
