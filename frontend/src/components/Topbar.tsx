import React from "react";

interface TopbarProps {
  title: string;
}

export const Topbar: React.FC<TopbarProps> = ({ title }) => {
  return (
    <header className="h-16 bg-white border-b border-slate-200/80 px-6 flex items-center justify-between shrink-0">
      <h1 className="text-base font-semibold text-slate-800">{title}</h1>
    </header>
  );
};
