import { expect, test } from '@playwright/test'
import { addKid, adjustBalance, createHousehold, enterMoney, kidProfile } from './flows'

test('a parent signs in and their opening balance, award, and spend survive reload', async ({ page }) => {
  await createHousehold(page)
  await addKid(page)
  await expect(kidProfile(page).getByText('$3.00', { exact: true })).toBeVisible()

  await enterMoney(page, 'Award', '2.25', 'Helped with the dishes')
  await expect(page.getByRole('status')).toHaveText('Saved')
  await expect(kidProfile(page).getByText('$5.25', { exact: true })).toBeVisible()

  await enterMoney(page, 'Spend', '7.25', 'Bought a book')
  await expect(page.getByRole('status')).toHaveText('Saved')

  await page.reload()
  await expect(kidProfile(page).getByText('-$2.00', { exact: true })).toBeVisible()
  await kidProfile(page).getByRole('button', { name: 'Ari' }).click()
  const entries = page.getByRole('listitem')
  await expect(entries).toHaveCount(3)
  await expect(entries.filter({ hasText: 'Opening balance' })).toContainText('$3.00')
  await expect(entries.filter({ hasText: 'Helped with the dishes' })).toContainText('$2.25')
  const spend = entries.filter({ hasText: 'Bought a book' })
  await expect(spend).toContainText('-$7.25')
  await expect(spend).toContainText('Feb 29, 2024 · Recorded by you')
})

test('a correction preserves the linked entry and its audit trail', async ({ page }) => {
  await createHousehold(page)
  await addKid(page)
  await adjustBalance(page)

  await page.reload()
  await expect(kidProfile(page).getByText('$1.75', { exact: true })).toBeVisible()
  await kidProfile(page).getByRole('button', { name: 'Ari' }).click()
  const entries = page.getByRole('listitem')
  await expect(entries).toHaveCount(2)
  const opening = entries.filter({ hasText: 'Opening balance' })
  await expect(opening).toContainText('$3.00')
  const adjustment = entries.filter({ hasText: 'Corrected the opening amount' })
  await expect(adjustment).toContainText('-$1.25')
  await expect(adjustment).toContainText('Recorded by you')
  await adjustment.getByRole('link', { name: 'View linked entry' }).click()
  expect(new URL(page.url()).hash).toBe(`#${await opening.getAttribute('id')}`)
})
