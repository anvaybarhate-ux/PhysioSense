/*
From Uiverse.io by emmanuelh-dev - https://uiverse.io/emmanuelh-dev/nervous-starfish-19
MIT License, Copyright (c) emmanuelh-dev, emmanuelh-dev (Emmanuel Hernandez)
Adapted to JSX and PhysioSense theme (scoped under .phy-window-card).
*/
import React from 'react';

const CSS = `
.phy-window-card {
  background: #ffffff;
  border-radius: 14px;
  border: 1px solid rgba(24, 48, 36, 0.12);
  box-shadow: 0 14px 32px -18px rgba(24, 48, 36, 0.22);
  overflow: hidden;
  transition: transform 0.25s ease, box-shadow 0.25s ease;
}

.phy-window-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 18px 36px -16px rgba(24, 48, 36, 0.28);
}

.phy-window-card__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 1px solid rgba(24, 48, 36, 0.08);
  background: rgba(246, 244, 238, 0.6);
}

.phy-window-card__dots {
  display: flex;
  align-items: center;
  gap: 6px;
}

.phy-window-card__dot {
  width: 11px;
  height: 11px;
  border-radius: 9999px;
  display: inline-block;
}

.phy-window-card__dot--1 { background-color: #2e7d5b; }
.phy-window-card__dot--2 { background-color: #8dc3aa; }
.phy-window-card__dot--3 { background-color: #183024; }

.phy-window-card__title {
  font-size: 12px;
  font-weight: 600;
  color: #3e4f45;
  letter-spacing: 0.04em;
}

.phy-window-card__content {
  padding: 18px 20px;
}
`;

export default function WindowCard({
  id,
  title = '',
  children,
  className = '',
  style = {}
}) {
  return (
    <>
      <style>{CSS}</style>
      <article id={id} className={`phy-window-card ${className}`.trim()} style={style}>
        <div className="phy-window-card__bar">
          <div className="phy-window-card__dots" aria-hidden="true">
            <span className="phy-window-card__dot phy-window-card__dot--1" />
            <span className="phy-window-card__dot phy-window-card__dot--2" />
            <span className="phy-window-card__dot phy-window-card__dot--3" />
          </div>
          {title && <span className="phy-window-card__title">{title}</span>}
        </div>
        <div className="phy-window-card__content">{children}</div>
      </article>
    </>
  );
}
