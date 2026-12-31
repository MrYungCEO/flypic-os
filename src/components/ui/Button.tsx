import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
    size?: 'sm' | 'md' | 'lg';
    isLoading?: boolean;
    icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
    children,
    variant = 'primary',
    size = 'md',
    isLoading,
    icon,
    className = '',
    disabled,
    ...props
}) => {
    const baseStyles = "inline-flex items-center justify-center font-medium transition-all duration-200 focus:outline-none disabled:cursor-not-allowed select-none disabled:bg-neutral-800 disabled:text-neutral-600 disabled:shadow-none";

    const sizes = {
        sm: "px-3 py-1.5 text-xs rounded-md",
        md: "px-4 py-2.5 text-sm rounded-md",
        lg: "px-6 py-3.5 text-base rounded-lg"
    };

    const variants = {
        primary: "bg-accent-600 hover:bg-accent-500 text-white shadow-md hover:shadow-lg border border-transparent",
        secondary: "bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 shadow-sm",
        danger: "bg-red-600 hover:bg-red-500 text-white shadow-sm",
        ghost: "bg-transparent hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200",
        outline: "bg-transparent border border-neutral-700 hover:border-neutral-600 text-neutral-300 hover:bg-neutral-800"
    };

    return (
        <button
            className={`${baseStyles} ${sizes[size]} ${variants[variant]} ${className}`}
            disabled={disabled || isLoading}
            {...props}
        >
            {isLoading ? (
                <>
                    <svg className="animate-spin -ml-1 mr-2 h-3 w-3 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    {children}
                </>
            ) : (
                <>
                    {icon && <span className="mr-2 opacity-80">{icon}</span>}
                    {children}
                </>
            )}
        </button>
    );
};
