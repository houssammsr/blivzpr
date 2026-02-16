import { type SVGProps } from 'react'
import Image from 'next/image'

export default function OpenAI(props: SVGProps<SVGSVGElement>) {
    return (
        <Image 
            src="/OpenAI.svg"
            alt="OpenAI"
            width={32}
            height={32}
            className="size-8"
        />
    )
}
