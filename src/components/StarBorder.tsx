
import React from 'react';

interface StarBorderProps {
  as?: React.ElementType;
  className?: string;
  color?: string;
  speed?: string;
  children?: React.ReactNode;
  [key: string]: any;
}

const StarBorder: React.FC<StarBorderProps> = ({
  as: Component = "button",
  className = "",
  color = "white",
  speed = "6s",
  children,
  ...props
}) => {
  const Comp = Component as any;
  return (
    <Comp className={`relative inline-block overflow-hidden rounded-[20px] p-[1px] ${className}`} {...props}>
      <div
        className="absolute w-[300%] h-[50%] opacity-70 bottom-[-11px] right-[-250%] rounded-full animate-star-movement-bottom z-0"
        style={{
          background: `radial-gradient(circle, ${color}, transparent 10%)`,
          animationDuration: speed,
          animationTimingFunction: 'linear',
          animationIterationCount: 'infinite'
        }}
      />
      <div
        className="absolute w-[300%] h-[50%] opacity-70 top-[-10px] left-[-250%] rounded-full animate-star-movement-top z-0"
        style={{
          background: `radial-gradient(circle, ${color}, transparent 10%)`,
          animationDuration: speed,
          animationTimingFunction: 'linear',
          animationIterationCount: 'infinite'
        }}
      />
      <div className="relative z-10 w-full h-full rounded-[20px] bg-black">
        {children}
      </div>
      <style jsx>{`
        @keyframes star-movement-bottom {
          0% { transform: translate(0%, 0%); opacity: 1; }
          50% { opacity: 0; }
          100% { transform: translate(-100%, 0%); opacity: 1; }
        }
        @keyframes star-movement-top {
          0% { transform: translate(0%, 0%); opacity: 1; }
          50% { opacity: 0; }
          100% { transform: translate(100%, 0%); opacity: 1; }
        }
        .animate-star-movement-bottom {
          animation-name: star-movement-bottom;
        }
        .animate-star-movement-top {
          animation-name: star-movement-top;
        }
      `}</style>
    </Comp>
  );
};

export default StarBorder;
