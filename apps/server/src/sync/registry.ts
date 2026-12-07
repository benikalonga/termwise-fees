import { feeCommands } from '../domain/fees';
import type { CommandRegistry } from './engine';

export const registry: CommandRegistry = {
  ...feeCommands,
};
