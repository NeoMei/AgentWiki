import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { UserAvatar, isSafeAvatarImageUrl, userInitials } from './UserAvatar';

describe('userInitials', () => {
  it('uses the first and last names for a readable account avatar', () => {
    expect(userInitials('Ada Lovelace', 'ada@example.com')).toBe('AL');
  });

  it('falls back to the email when the account has no display name', () => {
    expect(userInitials('', 'me@example.com')).toBe('ME');
  });
});

describe('UserAvatar', () => {
  const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';

  it('renders a validated raster data URL and falls back to initials on load error', () => {
    render(<UserAvatar name="Ada Lovelace" email="ada@example.com" avatarUrl={sampleDataUrl} />);
    const img = screen.getByRole('img', { name: 'Ada Lovelace' });
    expect(img).toHaveAttribute('src', sampleDataUrl);

    fireEvent.error(img);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('AL')).toBeInTheDocument();
  });

  it('renders preset color themes for preset avatar values', () => {
    const { container } = render(<UserAvatar name="Ada Lovelace" avatarUrl="preset:indigo" />);
    expect(container.querySelector('[data-avatar-preset="indigo"]')).toHaveTextContent('AL');
  });

  it('ignores unsafe avatar URLs and falls back to default initials', () => {
    expect(isSafeAvatarImageUrl('data:image/svg+xml;base64,PHN2Zy8+')).toBe(false);
    expect(isSafeAvatarImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeAvatarImageUrl('https://evil.example/avatar.png')).toBe(false);

    render(<UserAvatar name="Ada Lovelace" avatarUrl="data:image/svg+xml;base64,PHN2Zy8+" />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('AL')).toBeInTheDocument();
  });
});
