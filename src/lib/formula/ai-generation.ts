'use server';

import { generateText } from 'ai';
import { createAzure } from '@ai-sdk/azure';

interface ColumnInfo {
  key: string;
  label: string;
  type: string;
  excelRef: string;
}

interface GenerateFormulaOptions {
  prompt: string;
  columns: ColumnInfo[];
  sampleData?: Array<Record<string, any>>;
}

interface GenerateFormulaResult {
  success: boolean;
  formula?: string;
  error?: string;
}

export async function generateFormula({
  prompt,
  columns,
  sampleData = [],
}: GenerateFormulaOptions): Promise<GenerateFormulaResult> {
  try {
    // Build context about available columns
    const columnsContext = columns
      .map(col => `- {{${col.label}}} (${col.type}) - Excel reference: ${col.excelRef}`)
      .join('\n');

    // Build sample data context if available
    const sampleDataContext =
      sampleData.length > 0
        ? `\nSample data (first ${Math.min(sampleData.length, 5)} rows):\n` +
          sampleData
            .slice(0, 5)
            .map((row, index) => {
              const rowData = columns
                .map(col => {
                  const value = row[col.key];
                  const displayValue = value !== null && value !== undefined ? String(value) : '';
                  return `{{${col.label}}}: "${displayValue}"`;
                })
                .join(', ');
              return `Row ${index + 1}: ${rowData}`;
            })
            .join('\n')
        : '';

    const systemPrompt = `You are an expert Excel formula generator. Your task is to create Excel-compatible formulas based on user requests.

IMPORTANT RULES:
1. Use ONLY column references in this format: {{Column Name}} (exactly as provided in the available columns)
2. Generate ONLY the formula expression, no explanations
3. Always start formulas with "=" 
4. Use standard Excel functions like SUM, IF, CONCATENATE, LEFT, RIGHT, MID, UPPER, LOWER, TRIM, etc.
5. For text manipulation, use Excel functions like SUBSTITUTE to remove special characters
6. When referencing columns for operations like SUM, use the {{Column Name}} format
7. Make sure the formula is syntactically correct for Excel/HyperFormula
8. Consider the actual data patterns shown in the sample data when generating formulas
9. When you need boolean values, always use the TRUE() and FALSE() functions with parentheses, not bare TRUE or FALSE literals.
10. For conditional formulas (filters or "only run if" logic), ensure the formula ultimately evaluates to a boolean value (TRUE() or FALSE()).

Available columns:
${columnsContext}${sampleDataContext}

Examples of good formulas:
- =SUM({{Revenue}})
- =IF({{Status}}="Active", "Yes", "No")
- =CONCATENATE("Hello ", {{FirstName}})
- =LEFT({{FullName}}, FIND(" ", {{FullName}})-1)
- =SUBSTITUTE(SUBSTITUTE({{PhoneNumber}}, "-", ""), " ", "")
- =IF(ISERROR(FIND("@gmail.com", {{Email}})), "Work", "Personal")
- =CONCATENATE("Hey ", TRIM(LEFT({{FullName}}, FIND(" ", {{FullName}} & " ")-1)))`;

    const userPrompt = `Generate an Excel formula for this request: ${prompt}`;

    // Console log the complete prompt being sent to the AI model
    console.log('=== AI FORMULA GENERATION PROMPT ===');
    console.log('SYSTEM PROMPT:');
    console.log(systemPrompt);
    console.log('\nUSER PROMPT:');
    console.log(userPrompt);
    console.log('=====================================');

    // Validate Azure environment variables
    const resourceName = process.env.AZURE_OPENAI_RESOURCE_NAME;
    const apiKey = process.env.AZURE_OPENAI_API_KEY;
    const deployment = process.env.AZURE_OPENAI_FORMULA_DEPLOYMENT || 'gpt-5-mini';

    if (!resourceName || !apiKey) {
      console.error('Missing Azure OpenAI environment variables:', {
        hasResourceName: !!resourceName,
        hasApiKey: !!apiKey,
      });
      return {
        success: false,
        error: 'Azure OpenAI is not configured. Please set AZURE_OPENAI_RESOURCE_NAME and AZURE_OPENAI_API_KEY environment variables.',
      };
    }

    console.log('=== AZURE CONFIG ===');
    console.log('Resource:', resourceName);
    console.log('Deployment:', deployment);
    console.log('====================');

    // Create Azure OpenAI provider with environment variables
    const azure = createAzure({
      resourceName,
      apiKey,
    });

    const { text } = await generateText({
      model: azure(deployment),
      system: systemPrompt,
      prompt: userPrompt,
      maxOutputTokens: 200,
    });

    console.log('=== AI RESPONSE ===');
    console.log('Raw text:', text);
    console.log('===================');

    // Check if we got a valid response
    if (!text || !text.trim()) {
      console.error('Azure OpenAI returned empty response');
      return {
        success: false,
        error: 'AI returned an empty response. Please try again.',
      };
    }

    // Clean up the response (remove any extra explanations)
    let formula = text.trim();

    // Extract just the formula if there's extra text
    const formulaMatch = formula.match(/=[\s\S]*?(?=\n|$)/);
    if (formulaMatch) {
      formula = formulaMatch[0].trim();
    }

    // Ensure it starts with =
    if (!formula.startsWith('=')) {
      formula = '=' + formula;
    }

    // Final validation - formula should be more than just "="
    if (formula === '=') {
      console.error('Generated formula is empty (just "=")');
      return {
        success: false,
        error: 'AI generated an invalid formula. Please try rephrasing your request.',
      };
    }

    console.log('=== FINAL FORMULA ===');
    console.log('Formula:', formula);
    console.log('=====================');

    return {
      success: true,
      formula,
    };
  } catch (error) {
    console.error('Error generating formula:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to generate formula',
    };
  }
}
