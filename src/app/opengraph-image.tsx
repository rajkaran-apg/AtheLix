import { ImageResponse } from 'next/og';

export const alt = 'AtheLix: Sports and esports, connected';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#F4F2EA',
          color: '#172824',
          padding: 64,
          border: '12px solid #1D6B50',
          fontFamily: 'Georgia, serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 12,
              backgroundColor: '#1D6B50',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 32,
              fontWeight: 700,
            }}
          >
            A
          </div>
          <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: '-0.5px' }}>AtheLix</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 920 }}>
          <div style={{ fontSize: 60, lineHeight: 1.12, fontWeight: 600 }}>
            Sports and esports organizations, verified.
          </div>
          <div style={{ fontSize: 28, lineHeight: 1.35, color: '#4B5F58', fontFamily: 'sans-serif' }}>
            Follow teams, clubs, leagues, and upcoming schedules with consented player announcements and member networking.
          </div>
        </div>

        <div style={{ display: 'flex', gap: 24, fontSize: 22, color: '#1D6B50', fontFamily: 'sans-serif', fontWeight: 600 }}>
          <span>Directory</span>
          <span>·</span>
          <span>Schedules</span>
          <span>·</span>
          <span>Member Network</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
