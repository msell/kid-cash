import { expect, test } from '@playwright/test'
import { addKid, adjustBalance, createHousehold, createShareLink, enterMoney, kidProfile } from './flows'

test('a share link exposes one kid’s ledger and can be revoked', async ({ page, browser }) => {
  await createHousehold(page)
  await addKid(page, 'Bea')
  await addKid(page)
  await enterMoney(page, 'Award', '2.00', 'Helped with the dishes')
  await expect(page.getByRole('status')).toHaveText('Saved')
  await adjustBalance(page)
  const url = await createShareLink(page)

  const guest = await browser.newPage()
  try {
    const [sharedResponse] = await Promise.all([
      guest.waitForResponse((response) => new URL(response.url()).pathname === '/api/shared-ledger'),
      guest.goto(url),
    ])
    expect(sharedResponse.ok()).toBe(true)
    await expect(guest.getByRole('heading', { name: 'Ari’s ledger' })).toBeVisible()
    await expect(guest.getByText('$3.75', { exact: true })).toBeVisible()
    await expect(guest.getByText('Helped with the dishes')).toBeVisible()
    await expect(guest.getByRole('button')).toHaveCount(0)
    const ledger = await sharedResponse.json()
    expect(ledger).toEqual({
      name: 'Ari',
      balanceCents: 375,
      entries: expect.arrayContaining([
        { kind: 'award', amountCents: 200, effectiveDate: '2024-02-29', description: 'Helped with the dishes' },
        { kind: 'adjustment', amountCents: -125, effectiveDate: expect.any(String) },
        { kind: 'opening', amountCents: 300, effectiveDate: expect.any(String) },
      ]),
    })
    expect(ledger.entries).toHaveLength(3)

    await page.getByRole('button', { name: 'Revoke share link' }).click()
    await expect(page.getByRole('status')).toHaveText('Saved')
    await guest.reload()
    await expect(guest.getByRole('alert')).toHaveText('This share link is unavailable.')
  } finally {
    await guest.close()
  }
})

test('archiving preserves the ledger and restoring leaves the old link revoked', async ({ page, browser }) => {
  await createHousehold(page)
  await addKid(page)
  const oldLink = await createShareLink(page)
  await page.getByRole('button', { name: 'Archive profile' }).click()
  await expect(kidProfile(page)).toHaveCount(0)

  await page.reload()
  await page.getByRole('button', { name: 'Ari', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Archived kids' })).toBeVisible()
  await expect(page.getByRole('listitem')).toContainText('Opening balance')
  await expect(page.getByRole('listitem')).toContainText('Recorded by you')
  await page.getByRole('button', { name: 'Restore profile' }).click()
  await expect(kidProfile(page).getByText('$3.00', { exact: true })).toBeVisible()
  const newLink = await createShareLink(page)
  expect(newLink).not.toBe(oldLink)

  const guest = await browser.newPage()
  try {
    await guest.goto(oldLink)
    await expect(guest.getByRole('alert')).toHaveText('This share link is unavailable.')
    await guest.goto(newLink)
    await expect(guest.getByRole('heading', { name: 'Ari’s ledger' })).toBeVisible()
  } finally {
    await guest.close()
  }
})
