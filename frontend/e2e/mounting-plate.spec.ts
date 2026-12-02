import { expect, test } from '@playwright/test'

const corners: Array<[number, number]> = [
  [-48, -28],
  [48, -28],
  [-48, 28],
  [48, 28],
]

test('cuts four mounting holes, saves, reopens, and exports STL', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('96000.00')).toBeVisible()
  await page.getByRole('button', { name: 'New' }).click()
  await expect(page.getByLabel('Project status')).toHaveText('Untitled')
  const projectName = `Plate ${Date.now()}`
  const nameField = page.getByLabel('Project name')
  await nameField.fill(projectName)
  await nameField.blur()
  await expect(page.getByLabel('Project status')).toHaveText(projectName)
  await expect(page.getByText('96000.00')).toBeVisible()
  const blankSave = page.waitForResponse((response) => response.url().includes('/save') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Save' }).click()
  expect((await blankSave).ok()).toBeTruthy()

  for (const [x, y] of corners) {
    await page.getByRole('button', { name: 'Cylinder', exact: true }).click()
    await commitNumber(page, 'Position X, mm', x)
    await commitNumber(page, 'Position Y, mm', y)
    await page.getByRole('button', { name: /^Plate/ }).click()
    await page.getByRole('button', { name: 'Subtract', exact: true }).click()
    await page.getByRole('button', { name: /Cylinder \d+ Cylinder/ }).click()
    await expect(page.getByText('Building solid')).toBeHidden()
    await expect(page.getByText('The tool does not intersect the target.')).toHaveCount(0)
  }

  await expect(page.getByText(/93989\.\d{2}/)).toBeVisible()
  expect(Math.abs(Number(await page.getByLabel('Position Z, mm').inputValue()) - 5)).toBeLessThan(0.05)
  const frames = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let count = 0
        const start = performance.now()
        const tick = (now: number) => {
          count += 1
          if (now - start < 1000) requestAnimationFrame(tick)
          else resolve(count)
        }
        requestAnimationFrame(tick)
      }),
  )
  expect(frames).toBeGreaterThan(20)
  console.log(`viewportFramesPerSecond=${frames}`)
  await page.screenshot({ path: '../docs/editor.png' })
  await page.getByRole('button', { name: 'Rotate' }).click()
  const canvas = page.locator('canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('The viewport has no canvas.')
  await page.mouse.move(box.x + box.width - 48, box.y + 72)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 160, box.y + 140)
  await page.mouse.up()
  await expect(page.getByText(/93989\.\d{2}/)).toBeVisible()

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText(/93989\.\d{2}/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(page.getByText('Building solid')).toBeHidden()
  await expect(page.getByText(/93989\.\d{2}/)).toBeVisible()

  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByLabel('Project status')).toHaveText(projectName)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export STL' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.stl$/)
  const stream = await download.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk as Buffer)
  const bytes = Buffer.concat(chunks)
  expect(bytes.byteLength).toBeGreaterThan(84)
  const vertices = [...bytes.toString('utf8').matchAll(/vertex\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s+([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)].map((match) => match.slice(1).map(Number))
  expect(vertices.length).toBeGreaterThan(12)
  const span = (axis: number) => {
    const values = vertices.map((vertex) => vertex[axis] ?? 0)
    return Math.max(...values) - Math.min(...values)
  }
  expect(Math.abs(span(0) - 120)).toBeLessThan(1)
  expect(Math.abs(span(1) - 80)).toBeLessThan(1)
  const heights = vertices.map((vertex) => vertex[2] ?? 0)
  expect(Math.abs(Math.min(...heights) - 0)).toBeLessThan(1)
  expect(Math.abs(Math.max(...heights) - 10)).toBeLessThan(1)

  await page.reload()
  await page.getByLabel('Open project').selectOption({ label: projectName })
  await expect(page.getByText('Building solid')).toBeHidden()
  await expect(page.getByText(/93989\.\d{2}/)).toBeVisible()
  expect(Math.abs(Number(await page.getByLabel('Position Z, mm').inputValue()) - 5)).toBeLessThan(0.05)

  const versions = page.getByLabel('Restore version')
  await versions.focus()
  await expect(versions.locator('option', { hasText: 'v1' })).toBeAttached()
  await versions.selectOption({ label: 'v1' })
  await expect(page.getByText('Building solid')).toBeHidden()
  await expect(page.getByText('96000.00')).toBeVisible()
})

async function commitNumber(page: import('@playwright/test').Page, label: string, value: number) {
  const field = page.getByRole('textbox', { name: label })
  await field.fill(String(value))
  await field.press('Enter')
  await expect(field).toHaveValue(value.toFixed(2))
}
