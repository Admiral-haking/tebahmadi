import { describe, expect, it, vi } from 'vitest';
import { sendSmsIrTemplate } from './smsir';
describe('SMS.ir templates', () => {
  it('sends named parameters to Verify', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({status:1}), {status:200}));
    await sendSmsIrTemplate({apiKey:'test',templateId:123}, '09121234567', [{name:'trackingCode',value:'0451234567'}], fetcher);
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({mobile:'09121234567',templateId:123,parameters:[{name:'trackingCode',value:'0451234567'}]});
  });
  it('rejects invalid parameters before contacting the provider', async () => {
    const fetcher = vi.fn();
    await expect(sendSmsIrTemplate({apiKey:'test',templateId:123}, '09121234567', [{name:'CODE',value:''}], fetcher)).rejects.toThrow('sms_parameters_invalid');
    expect(fetcher).not.toHaveBeenCalled();
  });
});
