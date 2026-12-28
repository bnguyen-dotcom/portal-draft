import { type SubmitEvent, startTransition } from "react";

/**
 * Sends a form to an action without clearing it. With <form action>, React
 * resets the form afterwards, which sets menus and checkboxes back to what the
 * page loaded with, even though the choices on screen should stay.
 */
export const submitTo =
  (action: (formData: FormData) => void) =>
  (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => action(formData));
  };
