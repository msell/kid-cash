import { randomUUID } from 'node:crypto'
import { expect, type Page } from '@playwright/test'

const inbox = 'http://127.0.0.1:55424'
const signInSubject = 'Your Kid Cash sign-in code'

export const parentEmail = () => `parent-${randomUUID()}@kid-cash.test`

async function readCode(page: Page, email: string) {
  const mailbox = `${inbox}/api/v1/mailbox/${email.split('@')[0]}`
  const inbucket = await page.request.get(mailbox)
  if (inbucket.ok()) {
    const messages = await inbucket.json() as { id: string; subject: string }[]
    const match = messages.find(({ subject }) => subject === signInSubject)
    if (!match) return undefined
    const message = await (await page.request.get(`${mailbox}/${encodeURIComponent(match.id)}`)).json()
    return JSON.stringify(message.body).match(/\b\d{6}\b/)?.[0]
  }

  const search = await page.request.get(`${inbox}/api/v1/search`, { params: { query: `to:${email}` } })
  if (!search.ok()) throw new Error(`Could not read the test inbox (HTTP ${search.status()}).`)
  const { messages } = await search.json() as { messages: { ID: string; Subject: string }[] }
  const match = messages?.find(({ Subject }) => Subject === signInSubject)
  if (!match) return undefined
  const { HTML, Text } = await (await page.request.get(`${inbox}/api/v1/message/${match.ID}`)).json()
  return `${HTML} ${Text}`.match(/\b\d{6}\b/)?.[0]
}

export async function signIn(page: Page, email: string, url = '/') {
  await page.goto(url)
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Send sign-in code' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

  let code = ''
  await expect.poll(async () => {
    code = await readCode(page, email) ?? ''
    return code
  }, { message: 'Wait for the sign-in email', timeout: 15_000 }).toMatch(/^\d{6}$/)
  await page.getByLabel('Sign-in code').fill(code)
  await page.getByRole('button', { name: 'Verify code' }).click()
}

export async function createHousehold(page: Page) {
  await signIn(page, parentEmail())
  await page.getByLabel('Household name').fill('Maple Household')
  await page.getByRole('button', { name: 'Create household' }).click()
  await expect(page.getByRole('heading', { name: 'Maple Household' })).toBeVisible()
}

export const kidProfiles = (page: Page) => page.getByRole('region', { name: 'Kid profiles' })
export const kidProfile = (page: Page, name = 'Ari') =>
  kidProfiles(page).getByRole('article').filter({ has: page.getByRole('button', { name, exact: true }) })

export async function addKid(page: Page, name = 'Ari', initialBalance = '3.00') {
  await page.getByRole('button', { name: 'Add a kid', exact: true }).click()
  await page.getByLabel('Kid’s name').fill(name)
  await page.getByLabel('Initial balance in USD (optional)').fill(initialBalance)
  await page.getByRole('button', { name: 'Add kid', exact: true }).click()
  await expect(kidProfile(page, name)).toBeVisible()
}

export async function enterMoney(page: Page, kind: 'Award' | 'Spend', amount: string, description: string) {
  await kidProfile(page).getByRole('button', { name: kind, exact: true }).click()
  await page.getByLabel(`${kind} amount in USD`).fill(amount)
  await page.getByLabel('Description (optional)').fill(description)
  await page.getByLabel('Effective date').fill('2024-02-29')
  await page.getByRole('button', { name: `Save ${kind.toLowerCase()}` }).click()
}

export async function adjustBalance(page: Page) {
  await page.getByRole('button', { name: 'Adjust balance' }).click()
  await page.getByLabel('Adjustment amount in USD').fill('-1.25')
  await page.getByLabel('Reason').fill('Corrected the opening amount')
  await page.getByLabel('Earlier entry (optional)').selectOption({ label: await page
    .getByRole('option', { name: /Opening balance/ }).innerText() })
  await page.getByRole('button', { name: 'Save adjustment' }).click()
  await expect(page.getByRole('status')).toHaveText('Saved')
}

export async function createShareLink(page: Page) {
  await page.getByLabel('Link validity').selectOption({ label: 'No expiration' })
  await page.getByRole('button', { name: 'Create share link' }).click()
  const link = page.getByLabel('Copy this share link')
  await expect(link).toHaveValue(/#share=.+$/)
  return link.inputValue()
}
