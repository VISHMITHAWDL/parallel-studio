// Lucide icons, see lucide-LICENSE.txt
import React from 'react';
const paths = {
  LayoutDashboard: [
    [
      'rect',
      {
        width: '7',
        height: '9',
        x: '3',
        y: '3',
        rx: '1',
      },
    ],
    [
      'rect',
      {
        width: '7',
        height: '5',
        x: '14',
        y: '3',
        rx: '1',
      },
    ],
    [
      'rect',
      {
        width: '7',
        height: '9',
        x: '14',
        y: '12',
        rx: '1',
      },
    ],
    [
      'rect',
      {
        width: '7',
        height: '5',
        x: '3',
        y: '16',
        rx: '1',
      },
    ],
  ],
  FlaskConical: [
    [
      'path',
      {
        d: 'M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2',
      },
    ],
    [
      'path',
      {
        d: 'M6.453 15h11.094',
      },
    ],
    [
      'path',
      {
        d: 'M8.5 2h7',
      },
    ],
  ],
  UsersRound: [
    [
      'path',
      {
        d: 'M18 21a8 8 0 0 0-16 0',
      },
    ],
    [
      'circle',
      {
        cx: '10',
        cy: '8',
        r: '5',
      },
    ],
    [
      'path',
      {
        d: 'M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3',
      },
    ],
  ],
  ClipboardCheck: [
    [
      'rect',
      {
        width: '8',
        height: '4',
        x: '8',
        y: '2',
        rx: '1',
        ry: '1',
      },
    ],
    [
      'path',
      {
        d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2',
      },
    ],
    [
      'path',
      {
        d: 'm9 14 2 2 4-4',
      },
    ],
  ],
  Database: [
    [
      'ellipse',
      {
        cx: '12',
        cy: '5',
        rx: '9',
        ry: '3',
      },
    ],
    [
      'path',
      {
        d: 'M3 5V19A9 3 0 0 0 21 19V5',
      },
    ],
    [
      'path',
      {
        d: 'M3 12A9 3 0 0 0 21 12',
      },
    ],
  ],
  Scale: [
    [
      'path',
      {
        d: 'M12 3v18',
      },
    ],
    [
      'path',
      {
        d: 'm19 8 3 8a5 5 0 0 1-6 0zV7',
      },
    ],
    [
      'path',
      {
        d: 'M3 7h1a17 17 0 0 0 8-2 17 17 0 0 0 8 2h1',
      },
    ],
    [
      'path',
      {
        d: 'm5 8 3 8a5 5 0 0 1-6 0zV7',
      },
    ],
    [
      'path',
      {
        d: 'M7 21h10',
      },
    ],
  ],
  PanelLeftClose: [
    [
      'rect',
      {
        width: '18',
        height: '18',
        x: '3',
        y: '3',
        rx: '2',
      },
    ],
    [
      'path',
      {
        d: 'M9 3v18',
      },
    ],
    [
      'path',
      {
        d: 'm16 15-3-3 3-3',
      },
    ],
  ],
  PanelLeftOpen: [
    [
      'rect',
      {
        width: '18',
        height: '18',
        x: '3',
        y: '3',
        rx: '2',
      },
    ],
    [
      'path',
      {
        d: 'M9 3v18',
      },
    ],
    [
      'path',
      {
        d: 'm14 9 3 3-3 3',
      },
    ],
  ],
  Languages: [
    [
      'path',
      {
        d: 'm5 8 6 6',
      },
    ],
    [
      'path',
      {
        d: 'm4 14 6-6 2-3',
      },
    ],
    [
      'path',
      {
        d: 'M2 5h12',
      },
    ],
    [
      'path',
      {
        d: 'M7 2h1',
      },
    ],
    [
      'path',
      {
        d: 'm22 22-5-10-5 10',
      },
    ],
    [
      'path',
      {
        d: 'M14 18h6',
      },
    ],
  ],
  LogOut: [
    [
      'path',
      {
        d: 'm16 17 5-5-5-5',
      },
    ],
    [
      'path',
      {
        d: 'M21 12H9',
      },
    ],
    [
      'path',
      {
        d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4',
      },
    ],
  ],
  ChevronDown: [
    [
      'path',
      {
        d: 'm6 9 6 6 6-6',
      },
    ],
  ],
  Menu: [
    [
      'path',
      {
        d: 'M4 5h16',
      },
    ],
    [
      'path',
      {
        d: 'M4 12h16',
      },
    ],
    [
      'path',
      {
        d: 'M4 19h16',
      },
    ],
  ],
  X: [
    [
      'path',
      {
        d: 'M18 6 6 18',
      },
    ],
    [
      'path',
      {
        d: 'm6 6 12 12',
      },
    ],
  ],
  ArrowLeft: [
    [
      'path',
      {
        d: 'm12 19-7-7 7-7',
      },
    ],
    [
      'path',
      {
        d: 'M19 12H5',
      },
    ],
  ],
  ArrowRight: [
    [
      'path',
      {
        d: 'M5 12h14',
      },
    ],
    [
      'path',
      {
        d: 'm12 5 7 7-7 7',
      },
    ],
  ],
  Check: [
    [
      'path',
      {
        d: 'M20 6 9 17l-5-5',
      },
    ],
  ],
  CircleCheck: [
    [
      'circle',
      {
        cx: '12',
        cy: '12',
        r: '10',
      },
    ],
    [
      'path',
      {
        d: 'm9 12 2 2 4-4',
      },
    ],
  ],
  ListChecks: [
    [
      'path',
      {
        d: 'M13 5h8',
      },
    ],
    [
      'path',
      {
        d: 'M13 12h8',
      },
    ],
    [
      'path',
      {
        d: 'M13 19h8',
      },
    ],
    [
      'path',
      {
        d: 'm3 17 2 2 4-4',
      },
    ],
    [
      'path',
      {
        d: 'm3 7 2 2 4-4',
      },
    ],
  ],
  PencilLine: [
    [
      'path',
      {
        d: 'M13 21h8',
      },
    ],
    [
      'path',
      {
        d: 'm15 5 4 4',
      },
    ],
    [
      'path',
      {
        d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
      },
    ],
  ],
  Highlighter: [
    [
      'path',
      {
        d: 'm9 11-6 6v3h9l3-3',
      },
    ],
    [
      'path',
      {
        d: 'm22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4',
      },
    ],
  ],
  Flag: [
    [
      'path',
      {
        d: 'M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528',
      },
    ],
  ],
  Eraser: [
    [
      'path',
      {
        d: 'M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21',
      },
    ],
    [
      'path',
      {
        d: 'm5.082 11.09 8.828 8.828',
      },
    ],
  ],
  Upload: [
    [
      'path',
      {
        d: 'M12 3v12',
      },
    ],
    [
      'path',
      {
        d: 'm17 8-5-5-5 5',
      },
    ],
    [
      'path',
      {
        d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
      },
    ],
  ],
  Download: [
    [
      'path',
      {
        d: 'M12 15V3',
      },
    ],
    [
      'path',
      {
        d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
      },
    ],
    [
      'path',
      {
        d: 'm7 10 5 5 5-5',
      },
    ],
  ],
  Trash2: [
    [
      'path',
      {
        d: 'M10 11v6',
      },
    ],
    [
      'path',
      {
        d: 'M14 11v6',
      },
    ],
    [
      'path',
      {
        d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6',
      },
    ],
    [
      'path',
      {
        d: 'M3 6h18',
      },
    ],
    [
      'path',
      {
        d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
      },
    ],
  ],
  RotateCcw: [
    [
      'path',
      {
        d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8',
      },
    ],
    [
      'path',
      {
        d: 'M3 3v5h5',
      },
    ],
  ],
  Gauge: [
    [
      'path',
      {
        d: 'm12 14 4-4',
      },
    ],
    [
      'path',
      {
        d: 'M3.34 19a10 10 0 1 1 17.32 0',
      },
    ],
  ],
  Archive: [
    [
      'rect',
      {
        width: '20',
        height: '5',
        x: '2',
        y: '3',
        rx: '1',
      },
    ],
    [
      'path',
      {
        d: 'M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8',
      },
    ],
    [
      'path',
      {
        d: 'M10 12h4',
      },
    ],
  ],
  CheckCheck: [
    [
      'path',
      {
        d: 'M18 6 7 17l-5-5',
      },
    ],
    [
      'path',
      {
        d: 'm22 10-7.5 7.5L13 16',
      },
    ],
  ],
  ChartNoAxesColumn: [
    [
      'path',
      {
        d: 'M5 21v-6',
      },
    ],
    [
      'path',
      {
        d: 'M12 21V3',
      },
    ],
    [
      'path',
      {
        d: 'M19 21V9',
      },
    ],
  ],
  FileText: [
    [
      'path',
      {
        d: 'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z',
      },
    ],
    [
      'path',
      {
        d: 'M14 2v5a1 1 0 0 0 1 1h5',
      },
    ],
    [
      'path',
      {
        d: 'M10 9H8',
      },
    ],
    [
      'path',
      {
        d: 'M16 13H8',
      },
    ],
    [
      'path',
      {
        d: 'M16 17H8',
      },
    ],
  ],
  BookOpen: [
    [
      'path',
      {
        d: 'M12 7v14',
      },
    ],
    [
      'path',
      {
        d: 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z',
      },
    ],
  ],
  Layers: [
    [
      'path',
      {
        d: 'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z',
      },
    ],
    [
      'path',
      {
        d: 'M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12',
      },
    ],
    [
      'path',
      {
        d: 'M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17',
      },
    ],
  ],
  MousePointer2: [
    [
      'path',
      {
        d: 'M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z',
      },
    ],
  ],
};
export default function Icon({ name, size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name].map(([tag, attrs], i) => React.createElement(tag, { ...attrs, key: i }))}
    </svg>
  );
}
