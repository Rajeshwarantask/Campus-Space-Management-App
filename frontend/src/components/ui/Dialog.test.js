import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Dialog } from './Dialog';
import { Button } from './Button';
import { Field } from './Field';

function Trigger() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open reservation</Button>
      {open ? (
        <Dialog title="A101 · Lecture Hall" onClose={() => setOpen(false)} footer={<Button>Confirm</Button>}>
          <p>Dialog body</p>
        </Dialog>
      ) : null}
    </>
  );
}

test('opens as a labelled modal dialog and restores focus to its trigger', () => {
  render(<Trigger />);
  const trigger = screen.getByRole('button', { name: 'Open reservation' });
  trigger.focus();
  fireEvent.click(trigger);

  const dialog = screen.getByRole('dialog', { name: 'A101 · Lecture Hall' });
  expect(dialog).toHaveAttribute('aria-modal', 'true');
  expect(dialog).toContainElement(document.activeElement);

  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(document.activeElement).toBe(trigger);
});

test('closes from the labelled close button and keeps Tab inside the dialog', () => {
  const onClose = jest.fn();
  render(
    <Dialog title="Confirm" onClose={onClose} footer={<Button>Confirm</Button>}>
      <p>Body</p>
    </Dialog>
  );
  const dialog = screen.getByRole('dialog', { name: 'Confirm' });
  const close = screen.getByRole('button', { name: 'Close dialog' });
  const confirm = screen.getByRole('button', { name: 'Confirm' });

  confirm.focus();
  fireEvent.keyDown(dialog, { key: 'Tab' });
  expect(document.activeElement).toBe(close);

  close.focus();
  fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(confirm);

  fireEvent.click(close);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('submits through a form when a handler is supplied', () => {
  const onSubmit = jest.fn((event) => event.preventDefault());
  render(
    <Dialog title="Confirm" onClose={jest.fn()} onSubmit={onSubmit}>
      <Button type="submit">Submit</Button>
    </Dialog>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(onSubmit).toHaveBeenCalledTimes(1);
});

test('Field associates the label, hint and error with its control', () => {
  render(
    <Field id="email" label="Email" hint="Use your campus address." error="Email is required.">
      <input className="input" />
    </Field>
  );
  const input = screen.getByLabelText('Email');
  expect(input).toHaveAttribute('aria-invalid', 'true');
  expect(input).toHaveAccessibleDescription('Use your campus address. Email is required.');
});

test('Button reports loading state through disabled and aria-busy', () => {
  const onClick = jest.fn();
  render(
    <Button loading onClick={onClick}>
      Confirm booking
    </Button>
  );
  const button = screen.getByRole('button', { name: 'Confirm booking' });
  expect(button).toBeDisabled();
  expect(button).toHaveAttribute('aria-busy', 'true');
  fireEvent.click(button);
  expect(onClick).not.toHaveBeenCalled();
});
