import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TaskForm from '../TaskForm.jsx';

describe('TaskForm', () => {
  it('rechaza títulos vacíos, con solo espacios y fuera del límite', async () => {
    const onSubmit = vi.fn(async () => ({}));
    const { rerender } = render(<TaskForm onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: /crear tarea/i }));
    expect(await screen.findByText(/el título es obligatorio/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Título'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /crear tarea/i }));
    expect(await screen.findByText(/el título es obligatorio/i)).toBeInTheDocument();

    rerender(<TaskForm onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'x'.repeat(121) } });
    fireEvent.click(screen.getByRole('button', { name: /crear tarea/i }));
    expect(await screen.findByText(/120 caracteres/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('valida descripción y envía solo campos editables normalizados', async () => {
    const onSubmit = vi.fn(async () => ({ id: 'generated-by-api' }));
    render(<TaskForm onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Título'), { target: { value: '  Comprar pan  ' } });
    fireEvent.change(screen.getByLabelText(/descripción/i), { target: { value: 'x'.repeat(1001) } });
    fireEvent.click(screen.getByRole('button', { name: /crear tarea/i }));
    expect(await screen.findByText(/1000 caracteres/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/descripción/i), { target: { value: '  Integral  ' } });
    fireEvent.click(screen.getByRole('button', { name: /crear tarea/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      title: 'Comprar pan',
      description: 'Integral',
    }));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('id');
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('createdAt');
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('completed');
  });
});
