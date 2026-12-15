import type { Response } from 'express';
import { StoreController } from './store.controller';
import { StoreService } from './store.service';

describe('download response', () => {
  it('returns a PDF attachment and never exposes a Supabase URL', async () => {
    const bytes = Buffer.from('%PDF-private');
    const store = {
      limit: jest.fn().mockResolvedValue(undefined),
      download: jest.fn().mockResolvedValue({ bytes, filename: 'formation_decoder.pdf' }),
    } as unknown as StoreService;
    const response = {
      setHeader: jest.fn(),
      send: jest.fn().mockReturnValue('sent'),
    } as unknown as Response;
    const controller = new StoreController(store);
    await expect(controller.download({ token: 'private' }, '127.0.0.1', response)).resolves.toBe('sent');
    expect(response.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store, max-age=0');
    expect(response.send).toHaveBeenCalledWith(bytes);
  });
});
