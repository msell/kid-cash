import { expect, test } from '@playwright/test'
import { addKid, createHousehold, enterMoney, kidProfile, parentEmail, signIn } from './flows'

test('an invited parent can record an award until the owner removes their access', async ({ page, browser }) => {
  await createHousehold(page)
  await addKid(page)
  const email = parentEmail()
  await page.getByLabel('Parent’s email').fill(email)
  await page.getByRole('button', { name: 'Create invitation' }).click()
  const invitation = page.getByLabel('Send this seven-day invitation link to the parent')
  await expect(invitation).toHaveValue(/#invite=/)

  const invitedParent = await browser.newPage()
  try {
    await signIn(invitedParent, email, await invitation.inputValue())
    await invitedParent.getByRole('button', { name: 'Accept invitation' }).click()
    await expect(invitedParent.getByRole('heading', { name: 'Maple Household' })).toBeVisible()
    await expect(invitedParent.getByRole('heading', { name: 'Household parents' })).toHaveCount(0)
    await enterMoney(invitedParent, 'Award', '2.00', 'Helped with dinner')
    await expect(invitedParent.getByRole('status')).toHaveText('Saved')

    await page.getByRole('button', { name: 'Refresh household' }).click()
    await expect(kidProfile(page).getByText('$5.00', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Remove access' }).click()
    await expect(page.getByRole('status')).toHaveText('Parent removed')
    await expect(page.getByRole('listitem').filter({ hasText: 'Helped with dinner' })).toContainText(`Recorded by ${email}`)

    await enterMoney(invitedParent, 'Award', '1.00', 'After removal')
    await expect(invitedParent.getByRole('alert')).toHaveText('You do not have access to this household.')
    await invitedParent.reload()
    await expect(invitedParent.getByRole('heading', { name: 'Create your household' })).toBeVisible()
  } finally {
    await invitedParent.close()
  }
})
